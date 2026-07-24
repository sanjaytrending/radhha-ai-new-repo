# Update Mode Specification

This document describes the `--update` subcommand for incremental graph rebuilding.

## Update Flow

### Step 1: Load Manifest
Read the saved manifest from `graphify-out/.graphify_manifest.json`:
```json
{
  "files": {
    "path/to/file.py": {"mtime": 1234567890, "hash": "abc123..."},
    "path/to/doc.md": {"mtime": 1234567890, "hash": "def456..."}
  },
  "scan_root": "/absolute/path/to/scanned/directory"
}
```

### Step 2: Detect Changes
Re-scan the same directory. Compare:
- New files (not in manifest)
- Modified files (mtime or hash changed)
- Deleted files (in manifest but not in filesystem)

```python
def find_changed_files(old_manifest: dict, new_detection: dict) -> dict:
    old_files = old_manifest.get('files', {})
    new_files = {}

    for f in new_detection.get('files', {}).values():
        for path in f:
            new_files[path] = get_file_metadata(path)

    return {
        'new': [f for f in new_files if f not in old_files],
        'modified': [f for f in new_files if f in old_files and has_changed(f, old_files[f])],
        'deleted': [f for f in old_files if f not in new_files],
        'unchanged': [f for f in old_files if f in new_files and not has_changed(f, old_files[f])]
    }
```

### Step 3: Selective Re-extraction
Only re-extract new and modified files:
- For code files: run AST extraction
- For docs/papers/images: dispatch semantic extraction agents

### Step 4: Merge Results
Merge new extraction with cached extraction for unchanged files.

```python
def merge_with_cache(new_extraction: dict, cache_path: Path) -> dict:
    cached = json.loads(cache_path.read_text()) if cache_path.exists() else {'nodes': [], 'edges': [], 'hyperedges': []}

    # Deduplicate by nodeId
    seen = {n['id'] for n in cached['nodes']}
    merged_nodes = list(cached['nodes'])

    for n in new_extraction.get('nodes', []):
        if n['id'] not in seen:
            merged_nodes.append(n)
            seen.add(n['id'])

    merged_edges = cached['edges'] + new_extraction.get('edges', [])
    merged_hyperedges = cached.get('hyperedges', []) + new_extraction.get('hyperedges', [])

    return {
        'nodes': merged_nodes,
        'edges': merged_edges,
        'hyperedges': merged_hyperedges,
        'input_tokens': new_extraction.get('input_tokens', 0),
        'output_tokens': new_extraction.get('output_tokens', 0)
    }
```

### Step 5: Rebuild Graph
Run clustering, labeling, and export on merged extraction.

### Step 6: Save Updated Manifest
Save new manifest with all current file states.

## Edge Cases
- **Deleted files**: Remove their nodes from graph (or mark as DELETED)
- **Renamed files**: Treat as delete + new (hash differs)
- **Manifest missing**: Fall back to full rebuild
- **Corrupted manifest**: Fall back to full rebuild