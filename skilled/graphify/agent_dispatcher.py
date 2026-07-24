# agent_dispatcher.py
"""Graphify Semantic Extraction Agent Dispatcher

ThisLag demonstrates how to build the subagent prompt and dispatch a
`general-purpose` agent for a chunk of content files.
"""
import json
from pathlib import Path
from typing import List

# Example prompt template that will be sent to the agent. In a real
# implementation this string will be injected with the actual file list
# and बिट्स like `CHUNK_NUM`, `TOTAL_CHUNKS`, etc.
EXTRATION_PROMPT_TEMPLATE = """
{
  "schema": {
    "type": "object",
    "properties": {
      "nodeId": {"type": "string"},
      "nodeType": {"type": "string"},
      "nodeTitle": {"type": "string"},
      "nodeContent": {"type": "string"},
      "sourceFile": {"type": "string"},
      "confidence": {"type": "number"}
    },
    "required": ["nodeId", "nodeType", "nodeTitle", "sourceFile"]
  },
  "fileList": {FILES},
  "chunkNum": {CHUNK_NUM},
  "totalChunks": {TOTAL_CHUNKS},
  "deepMode": {DEEP_MODE},
  "chunkPath": "{CHUNK_PATH}"
}
"""


def build_prompt(file_list: List[str], chunk_num: int, total_chunks: int, deep_mode: bool, chunk_path: Path) -> str:
    """Return the agent prompt with placeholders replaced."""
    files_json = json.dumps(file_list)
    prompt = EXTRATION_PROMPT_TEMPLATE
    prompt = prompt.replace('{FILES}', files_json)
    prompt = prompt.replace('{CHUNK_NUM}', str(chunk_num))
    prompt = prompt.replace('{TOTAL_CHUNKS}', str(total_chunks))
    prompt = prompt.replace('{DEEP_MODE}', str(deep_mode).lower())
    prompt = prompt.replace('{CHUNK_PATH}', str(chunk_path))
    return prompt


# In a live system this function would actually dispatch the agent via
# the `Agent` tool with `subagent_type="general-purpose"`.
# For the purpose of this repository we only build the prompt.

def dispatch_stub(sample_files: List[str]):
    prompt = build_prompt(sample_files, 1, 1, False, Path('/tmp/chunk.json'))
    print(prompt)


if __name__ == '__main__':
    import sys
    if len(sys.argv) < 2:
        print('Usage: python agent_dispatcher.py <file1> [file2 ...]')
        sys.exit(1)
    files = sys.argv[1:]
    dispatch_stub(files)
