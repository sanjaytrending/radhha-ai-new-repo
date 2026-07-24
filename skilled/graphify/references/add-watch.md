# Add/Watch Modes Specification

## `/graphify add <url>` Flow

### Purpose
Add a new URL/document to the existing graph without rebuilding everything.

### Steps
1. **Fetch URL**
   - Download to `./raw/` subdirectory
   - Supported: HTML, PDF, Markdown, GitHub repos
   - Untrusted URLs: Require user confirmation for external domains

2. **Parse Content**
   - HTML: Strip tags, keep text
   - PDF: Extract text (use pdfminer or similar)
   - Markdown: Parse frontmatter, keep full content
   - GitHub: Clone repo, then run on cloned path

3. **Extract Entities**
   - Run semantic extraction on fetched content
   - Use `author`/`contributor` flags for metadata tagging

4. **Merge into Graph**
   - Load existing `graphify-out/graph.json`
   - Add new nodes/edges (with deduplication)
   - Re-run community detection if node count > 50
   - Update labels for affected communities

5. **Save Updated Graph**
   - Write to `graphify-out/graph.json`
   - Update manifest with new file entries

### Example Commands
```
/graphify add https://arxiv.org/pdf/1234.5678.pdf --author "Smith et al." --contributor "radha-ai"
/graphify add https://docs.example.com/api.md
/graphify add https://github.com/owner/repo --branch main
```

## `/graphify --watch` Flow

### Purpose
Watch a directory for changes and auto-rebuild the graph.

### Steps
1. **Setup File Watcher**
   - Use `watchdog` library for cross-platform watching
   - Monitor only extensions in `SUPPORTED_EXTENSIONS`
   - Ignore `graphify-out/` directory

2. **Debounce Changes**
   - Wait 2 seconds after last change before triggering
   - Batch multiple file changes together

3. **Incremental Update**
   - For each changed file: run extraction if needed
   - Merge into existing graph.json
   - Run clustering only if community composition might change

4. **Auto-Export**
   - Regenerate HTML output
   - Keep existing GRAPH_REPORT.md (or update)

### Implementation Hint
```python
from watchdog.observers import Observer
from watchdog.events import FileSystemEventHandler

class GraphifyHandler(FileSystemEventHandler):
    def on_modified(self, event):
        if is_supported_file(event.src_path):
            trigger_rebuild(event.src_path)

observer = Observer()
observer.schedule(GraphifyHandler(), path='.', recursive=True)
observer.start()
```

### Resource Management
- Limit watch to 1000 files max
- Skip binary files (images/video) unless they have sidecar .txt
- Stop watching if graph exceeds 10,000 nodes