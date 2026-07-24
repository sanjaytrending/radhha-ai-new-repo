#!/usr/bin/env python3
"""
File Detection Module for Graphify Skill

Scans local paths and GitHub URLs for supported file types and categorizes them.
Supports code, documentation, papers, images, and video files.
"""

import os
import re
from pathlib import Path
from typing import Dict, List, Tuple, Any
from urllib.parse import urlparse
import tempfile
import json

SUPPORTED_EXTENSIONS = {
    'code': {
        '.py', '.pyi', '.ts', '.tsx', '.js', '.jsx', '.co', '.cue',
        '.go', '.rs', '.java', '.cpp', '.cc', '.cxx', '.c', '.h', '.hpp',
        '.cs', '.php', '.rb', '.swift', '.kt', '.scala', '.rust', '.toml'
    },
    'docs': {
        '.md', '.mdx', '.rst', '.txt', '.md', '.ans', '.ipynb',
        '.pdf', '.docx', '.pdf', '.tex', '.asciidoc', '.adoc'
    },
    'papers': {
        '.pdf', '.bib', '.zotero', '.ris'
    },
    'images': {
        '.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.tiff', '.bmp'
    },
    'video': {
        '.mp4', '.mov', '.avi', '.wmv', '.flv', '.mkv', '.webm', '.m4v'
    }
}

# Flatten all extensions for fast lookup
ALL_EXTENSIONS = set()
for file_type, extensions in SUPPORTED_EXTENSIONS.items():
    ALL_EXTENSIONS.update(extensions)


def is_supported_file(filepath: str) -> bool:
    """Check if a file is supported based on extension"""
    ext = Path(filepath).suffix.lower()
    return ext in ALL_EXTENSIONS


def extract_file_type(filepath: str) -> str:
    """Determine file type based on extension"""
    ext = Path(filepath).suffix.lower()
    for file_type, extensions in SUPPORTED_EXTENSIONS.items():
        if ext in extensions:
            return file_type
    return 'unknown'


def estimate_words_from_file(filepath: str) -> int:
    """Estimate word count from text-based documents"""
    try:
        # PDF rough estimate (250 words per page)
        if filepath.endswith('.pdf'):
            return 250
        elif filepath.endswith('.txt') or filepath.endswith('.md') or filepath.endswith('.md'):
            with open(filepath, 'r', encoding='utf-8') as f:
                content = f.read()
                return len(content.split())
        elif filepath.endswith('.py'):
            # Python files: ~20 words per line
            with open(filepath, 'r') as f:
                lines = f.readlines()
                return len([line for line in lines if not line.strip().startswith('#')]) * 20
        elif filepath.endswith('.js'):
            # JavaScript: ~15 words per line
            with open(filepath, 'r') as f:
                lines = f.readlines()
                return len([line for line in lines if not line.strip().startswith('//')]) * 15
    except Exception:
        pass
    return 0


def scan_local_path(path: Path) -> Dict[str, Any]:
    """Scan a local directory for supported files"""
    files_by_type = {'code': [], 'docs': [], 'papers': [], 'images': [], 'video': []}
    skipped_sensitive = []
    total_files = 0
    total_words = 0

    for root, dirs, filenames in os.walk(path):
        # Skip graphify-out directory to avoid scanning generated files
        if 'graphify-out' in root.split(os.sep):
            continue

        # Skip sensitive directories
        sensitive_dirs = {'__pycache__', '.git', '.svn', '.hg', '.gitignore'}
        dirs[:] = [d for d in dirs if d not in sensitive_dirs]

        for filename in filenames:
            filepath = Path(root) / filename
            ext = filepath.suffix.lower()

            # Track skipped sensitive files
            if any(exclude in str(filepath).lower() for exclude in
                   ['.env', '.secret', '.key', '.password', '.token']):
                skipped_sensitive.append(str(filepath))
                continue

            # Categorize file
            for file_type, extensions in SUPPORTED_EXTENSIONS.items():
                if ext in extensions:
                    files_by_type[file_type].append(str(filepath))
                    total_files += 1
                    total_words += estimate_words_from_file(str(filepath))
                    break

    return {
        'files': files_by_type,
        'total_files': total_files,
        'total_words': total_words,
        'skipped_sensitive': len(skipped_sensitive),
        'skipped_sensitive_files': skipped_sensitive
    }


def extract_repo_name_from_github_url(url: str) -> str:
    """Extract repository name from GitHub URL"""
    parsed = urlparse(url)
    path = parsed.path

    # Handle various GitHub URL formats
    match = re.match(r'^/([^/]+)/([^/]+)(?:\.git)?$', path)
    if match:
        return f"{match.group(1)}/{match.group(2)}"

    # Handle without / prefix
    match = re.match(r'^([^/]+)/([^/]+)(?:\.git)?$', path.strip('/'))
    if match:
        return f"{match.group(1)}/{match.group(2)}"

    # Handle with @owner pattern
    if '@' in url:
        return url.split('@')[-1].split('/')[1]

    # Fallback to basename
    return Path(path).stem


def process_github_url(url: str, work_dir: Path) -> Dict[str, Any]:
    """Process a GitHub URL and download repository"""
    repo_name = extract_repo_name_from_github_url(url)
    repo_path = work_dir / repo_name

    print(f"Would download {url} to {repo_path}")
    # In a real implementation, this would use git clone or GitHub API
    # For now, return placeholder data

    return {
        'local_path': str(repo_path),
        'repo_name': repo_name,
        'status': 'download_placeholder',
        'message': f'Skipping actual download - enable GitHub clone for real use'
    }


def detect_files(path_or_url: str, work_dir: Path) -> Dict[str, Any]:
    """
    Main entry point for file detection
    Handles both local paths and GitHub URLs
    """
    # GitHub URL detection
    if path_or_url.startswith(('http://github.com', 'https://github.com')):
        result = process_github_url(path_or_url, work_dir)
        if result['status'] == 'download_placeholder':
            return {
                'files': {'code': [], 'docs': [], 'papers': [], 'images': [], 'video': []},
                'total_files': 0,
                'total_words': 0,
                'scan_root': result['local_path'],
                'skipped_sensitive': 0,
                'skipped_sensitive_files': [],
                'source_type': 'github_url',
                'status': result['status']
            }
        # Recursively scan the downloaded repo
        return detect_files(result['local_path'], work_dir)

    # Local path detection
    path = Path(path_or_url)

    if not path.exists():
        raise ValueError(f"Path does not exist: {path_or_url}")

    result = scan_local_path(path)
    result.update({
        'scan_root': str(path.resolve()),
        'source_type': 'local_path'
    })

    return result


def validate_detection_result(detection_result: Dict[str, Any]) -> bool:
    """Validate that detection result has expected structure"""
    required_keys = ['files', 'total_files', 'total_words', 'scan_root']
    for key in required_keys:
        if key not in detection_result:
            print(f"Validation failed: missing key '{key}'")
            return False

    files = detection_result['files']
    expected_file_types = ['code', 'docs', 'papers', 'images', 'video']
    for file_type in expected_file_types:
        if file_type not in files:
            print(f"Validation failed: missing file type '{file_type}'")
            return False
        if not isinstance(files[file_type], list):
            print(f"Validation failed: files['{file_type}'] is not a list")
            return False

    return True


def print_detection_summary(detection_result: Dict[str, Any]):
    """Print a clean summary of detection results"""
    print(f"Corpus: {detection_result['total_files']} files · ~{detection_result['total_words']:,} words")
    for file_type, files in detection_result['files'].items():
        if files:
            print(f"  {file_type}: {len(files)} files")
            for f in files[:3]:  # Show first 3 files only
                print(f"    - {os.path.basename(f)}")
            if len(files) > 3:
                print(f"    ... and {len(files) - 3} more")


def detect_files_with_validation(path_or_url: str, work_dir: Path = Path('.')) -> Dict[str, Any]:
    """Alias for detect_files with validation"""
    detection_result = detect_files(path_or_url, work_dir)

    if not validate_detection_result(detection_result):
        raise ValueError("Detection validation failed - malformed result")

    return detection_result


if __name__ == '__main__':
    """CLI entry point for testing"""
    import argparse

    parser = argparse.ArgumentParser(description='Detect files for graphify')
    parser.add_argument('path', help='Path or URL to analyze')
    parser.add_argument('--work-dir', default='.', help='Working directory for temporary files')
    parser.add_argument('--json', action='store_true', help='Output JSON format')

    args = parser.parse_args()

    try:
        result = detect_files_with_validation(args.path, Path(args.work_dir))

        if args.json:
            print(json.dumps(result, indent=2))
        else:
            print_detection_summary(result)

    except Exception as e:
        print(f"Error: {e}")
        exit(1)