#!/usr/bin/env python3
"""
JSON Exporter for Graphify Skill

Exports the graph in GraphRAG-ready JSON format.
"""

import json
from pathlib import Path
from typing import Dict, Any


def export_to_graphrag_json(graph_data: Dict[str, Any], output_path: Path) -> bool:
    """
    Export graph data in GraphRAG-ready JSON format.

    Args:
        graph_data: Result from build_graph_from_extraction() or merge operations
        output_path: Destination path for JSON file

    Returns:
        bool: True if export succeeded
    """
    try:
        # Create GraphRAG format structure
        graphrag_data = {
            'nodes': [],
            'edges': [],
            'hyperedges': [],
            'metadata': {
                'total_nodes': len(graph_data.get('nodes', [])),
                'total_edges': len(graph_data.get('edges', [])),
                'total_communities': len(list(set(graph_data.get('communities', {}).values()))),
                'input_tokens': graph_data.get('input_tokens', 0),
                'output_tokens': graph_data.get('output_tokens', 0)
            }
        }

        # Normalize and export nodes
        for node in graph_data.get('nodes', []):
            node_copy = node.copy()
            # Ensure required fields exist
            node_copy.setdefault('id', node_copy.get('nodeId', ''))
            node_copy.setdefault('title', node_copy.get('title', node_copy.get('nodeTitle', '')))
            node_copy.setdefault('content', node_copy.get('content', node_copy.get('nodeContent', '')))
            node_copy.setdefault('source_file', node_copy.get('sourceFile', node_copy.get('source_file', '')))
            graphrag_data['nodes'].append(node_copy)

        # Export edges
        for edge in graph_data.get('edges', []):
            edge_copy = edge.copy()
            # Ensure source/target are present
            if edge_copy.get('source') and edge_copy.get('target'):
                graphrag_data['edges'].append(edge_copy)

        # Export hyperedges if they exist
        if graph_data.get('hyperedges'):
            graphrag_data['hyperedges'].extend(graph_data.get('hyperedges', []))

        # Write to file
        output_path.write_text(json.dumps(graphrag_data, indent=2), encoding='utf-8')
        return True

    except Exception as e:
        print(f"JSON export error: {e}")
        return False


def export_summary_to_path(graph_data: Dict[str, Any], output_path: Path) -> bool:
    """Create a lightweight summary for quick loading"""
    summary = {
        'nodes': len(graph_data.get('nodes', [])),
        'edges': len(graph_data.get('edges', [])),
        'communities': len(list(set(graph_data.get('communities', {}).values()))),
        'input_tokens': graph_data.get('input_tokens', 0),
        'output_tokens': graph_data.get('output_tokens', 0),
        'hash': hash(str(sorted([
            sorted(e.items()) if isinstance(e, dict) else e
            for e in graph_data.get('edges', [])
        ])[:10]))  # Simple hash of first 10 items
    }
    try:
        output_path.write_text(json.dumps(summary, indent=2))
        return True
    except Exception as e:
        print(f"Summary export error: {e}")
        return False


if __name__ == '__main__':
    sample_data = {
        'nodes': [
            {'id': 'n1', 'title': 'Authentication', 'type': 'Concept', 'source_file': '/path/docs/auth.md'},
            {'id': 'n2', 'title': 'Database', 'type': 'Concept', 'source_file': '/path/docs/db.md'}
        ],
        'edges': [
            {'source': 'n1', 'target': 'n2', 'type': 'uses'}
        ],
        'input_tokens': 10,
        'output_tokens': 5
    }

    successful = export_to_graphrag_json(sample_data, Path('sample_graph.json'))
    print(f"Graph export successful: {successful}")