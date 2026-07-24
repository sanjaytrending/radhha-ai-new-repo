#!/usr/bin/env python3
"""
Graph Builder Module for Graphify Skill

Builds a knowledge graph from extracted nodes and edges,
applies community detection, and generates labels.
"""

import json
from collections import defaultdict
from pathlib import Path
from typing import Dict, List, Set, Tuple, Any, Optional
import hashlib


def generate_node_id(node_data: Dict[str, Any]) -> str:
    """Generate a deterministic node ID from node properties"""
    content = f"{node_data.get('sourceFile', '')}:{node_data.get('nodeTitle', '')}:{node_data.get('nodeType', '')}"
    return hashlib.sha256(content.encode()).hexdigest()[:16]


def build_graph_from_extraction(extraction_data: Dict[str, Any], directed: bool = False) -> Dict[str, Any]:
    """
    Build a graph from AST + semantic extraction data.

    Args:
        extraction_data: Dict with 'nodes', 'edges', 'input_tokens', 'output_tokens'
        directed: Whether to preserve edge direction

    Returns:
        Graph dict with nodes, edges, and metadata
    """
    nodes = extraction_data.get('nodes', [])
    edges = extraction_data.get('edges', [])

    # Deduplicate nodes by ID
    seen_ids: Set[str] = set()
    unique_nodes = []
    for node in nodes:
        node_id = node.get('id', generate_node_id(node))
        if node_id not in seen_ids:
            node['id'] = node_id
            seen_ids.add(node_id)
            unique_nodes.append(node)

    # Build adjacency list for clustering
    adjacency: Dict[str, Set[str]] = defaultdict(set)
    for edge in edges:
        source = edge.get('source')
        target = edge.get('target')
        if source and target:
            adjacency[source].add(target)
            if not directed:
                adjacency[target].add(source)

    # Simple community detection using label propagation
    communities = label_propagation(adjacency, len(unique_nodes))

    # Calculate cohesion scores
    cohesion = calculate_cohesion(communities, adjacency)

    # Generate community labels
    labels = generate_community_labels(communities, unique_nodes)

    return {
        'nodes': unique_nodes,
        'edges': edges,
        'communities': communities,
        'cohesion': cohesion,
        'labels': labels,
        'metadata': {
            'total_nodes': len(unique_nodes),
            'total_edges': len(edges),
            'total_communities': len(set(communities.values()))
        }
    }


def label_propagation(adjacency: Dict[str, Set[str]], num_nodes: int) -> Dict[str, int]:
    """
    Simplified label propagation for community detection.
    Assigns each node to a community based on neighbor labels.
    """
    communities = {}
    nodes = list(adjacency.keys())

    if not nodes:
        return {}

    # Initialize each node to its own community
    for node in nodes:
        communities[node] = hash(node) % max(1, num_nodes // 10)

    # Propagate labels (simplified - just one iteration)
    changed = True
    iterations = 0
    max_iterations = 10

    while changed and iterations < max_iterations:
        changed = False
        iterations += 1

        for node in nodes:
            neighbors = adjacency.get(node, set())
            if not neighbors:
                continue

            # Count neighbor communities
            neighbor_communities = defaultdict(int)
            for neighbor in neighbors:
                if neighbor in communities:
                    neighbor_communities[communities[neighbor]] += 1

            if neighbor_communities:
                # Assign most common neighbor community
                most_common = max(neighbor_communities.items(), key=lambda x: x[1])
                if communities.get(node) != most_common[0]:
                    communities[node] = most_common[0]
                    changed = True

    return communities


def calculate_cohesion(communities: Dict[str, int], adjacency: Dict[str, Set[str]]) -> Dict[int, float]:
    """Calculate cohesion score for each community"""
    # Group nodes by community
    community_nodes = defaultdict(set)
    for node, comm_id in communities.items():
        community_nodes[comm_id].add(node)

    cohesion = {}
    for comm_id, nodes in community_nodes.items():
        # Calculate ratio of edges within community
        internal_edges = 0
        for node in nodes:
            for neighbor in adjacency.get(node, set()):
                if neighbor in nodes:
                    internal_edges += 1

        total_possible = len(nodes) * (len(nodes) - 1)
        if total_possible > 0:
            cohesion[comm_id] = internal_edges / total_possible
        else:
            cohesion[comm_id] = 0.0

    return cohesion


def generate_community_labels(communities: Dict[str, int], nodes: List[Dict[str, Any]]) -> Dict[int, str]:
    """Generate human-readable labels for communities based on node content"""
    # Group nodes by community
    community_nodes = defaultdict(list)
    for node in nodes:
        node_id = node.get('id', '')
        if node_id in communities:
            community_nodes[communities[node_id]].append(node)

    labels = {}
    for comm_id, comm_nodes in community_nodes.items():
        # Extract keywords from node titles and types
        titles = [n.get('title', '') or n.get('nodeTitle', '') for n in comm_nodes]
        types = [n.get('type', '') or n.get('nodeType', '') for n in comm_nodes]

        # Simple keyword extraction - in production would use LLM
        all_text = ' '.join(titles + types).lower()

        # Find most common terms
        keywords = extract_keywords(all_text)
        if keywords:
            labels[comm_id] = keywords[0].title()
        else:
            labels[comm_id] = f"Community {comm_id}"

    return labels


def extract_keywords(text: str) -> List[str]:
    """Extract keywords from text (simple implementation)"""
    # Remove common words
    stop_words = {'the', 'and', 'or', 'of', 'in', 'on', 'to', 'for', 'with', 'a', 'an', 'is', 'are'}

    words = text.split()
    keywords = []

    for word in words:
        # Clean word
        clean = ''.join(c for c in word if c.isalnum())
        if clean and clean not in stop_words and len(clean) > 3:
            keywords.append(clean)

    # Return unique keywords, sorted by frequency not implemented here
    return list(dict.fromkeys(keywords))


def find_god_nodes(graph: Dict[str, Any], top_n: int = 5) -> List[Dict[str, Any]]:
    """Find highly connected nodes (hubs) in the graph"""
    nodes = graph.get('nodes', [])
    edges = graph.get('edges', [])

    # Count connections per node
    connection_count = defaultdict(int)
    for edge in edges:
        source = edge.get('source')
        target = edge.get('target')
        if source:
            connection_count[source] += 1
        if target:
            connection_count[target] += 1

    # Find top nodes
    top_nodes = sorted(connection_count.items(), key=lambda x: -x[1])[:top_n]

    god_nodes = []
    for node_id, count in top_nodes:
        node_data = next((n for n in nodes if n.get('id') == node_id), None)
        if node_data:
            god_nodes.append({
                'node': node_data,
                'connections': count
            })

    return god_nodes


def find_surprising_connections(graph: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Find unexpected connections between distant communities"""
    communities = graph.get('communities', {})
    edges = graph.get('edges', [])

    # Find edges that cross community boundaries
    cross_community = []
    for edge in edges:
        source = edge.get('source')
        target = edge.get('target')
        if source and target:
            source_comm = communities.get(source)
            target_comm = communities.get(target)
            if source_comm and target_comm and source_comm != target_comm:
                cross_community.append({
                    'edge': edge,
                    'source_community': source_comm,
                    'target_community': target_comm
                })

    return cross_community


def suggest_questions(graph: Dict[str, Any], labels: Dict[int, str]) -> List[str]:
    """Generate natural language questions based on the graph structure"""
    nodes = graph.get('nodes', [])
    communities = graph.get('communities', {})

    questions = []

    # Question about community relationships
    if len(labels) > 1:
        community_names = list(labels.values())
        questions.append(f"How do {community_names[0]} and {community_names[1]} relate to each other?")

    # Question about key concepts
    if nodes:
        titles = [n.get('title', '') or n.get('nodeTitle', '') for n in nodes[:10]]
        if titles:
            questions.append(f"What are the connections between {titles[0]} and {titles[1] if len(titles) > 1 else titles[0]}?")

    # Question about community size
    community_sizes = defaultdict(int)
    for comm_id in communities.values():
        community_sizes[comm_id] += 1

    if community_sizes:
        largest_comm = max(community_sizes.items(), key=lambda x: x[1])
        questions.append(f"What are the main concepts in the {labels.get(largest_comm[0], 'largest')} community?")

    return questions


def export_to_json(graph: Dict[str, Any], output_path: Path) -> bool:
    """Export graph to JSON format for GraphRAG"""
    try:
        # Build RAG-ready format
        rag_format = {
            'nodes': [],
            'edges': [],
            'metadata': graph.get('metadata', {})
        }

        for node in graph.get('nodes', []):
            rag_format['nodes'].append({
                'id': node.get('id'),
                'type': node.get('type', node.get('nodeType', 'unknown')),
                'title': node.get('title', node.get('nodeTitle', '')),
                'content': node.get('content', node.get('nodeContent', '')),
                'source': node.get('sourceFile', node.get('source_file', ''))
            })

        for edge in graph.get('edges', []):
            rag_format['edges'].append({
                'source': edge.get('source'),
                'target': edge.get('target'),
                'type': edge.get('type', 'related_to')
            })

        output_path.write_text(json.dumps(rag_format, indent=2))
        return True
    except Exception as e:
        print(f"Export error: {e}")
        return False


def export_to_jsonld(graph: Dict[str, Any], output_path: Path) -> bool:
    """Export graph to JSON-LD format"""
    try:
        jsonld = {
            '@context': 'https://schema.org/',
            '@graph': []
        }

        for node in graph.get('nodes', []):
            node_ld = {
                '@id': f"graphify:{node.get('id', '')}",
                '@type': 'Thing',
                'name': node.get('title', node.get('nodeTitle', '')),
                'description': node.get('content', node.get('nodeContent', ''))
            }
            jsonld['@graph'].append(node_ld)

        output_path.write_text(json.dumps(jsonld, indent=2))
        return True
    except Exception as e:
        print(f"JSON-LD export error: {e}")
        return False


if __name__ == '__main__':
    # Test with sample data
    sample_extraction = {
        'nodes': [
            {'id': 'node1', 'title': 'Authentication', 'type': 'Concept'},
            {'id': 'node2', 'title': 'Database', 'type': 'Concept'},
            {'id': 'node3', 'title': 'Password Policy', 'type': 'Concept'}
        ],
        'edges': [
            {'source': 'node1', 'target': 'node2'},
            {'source': 'node1', 'target': 'node3'}
        ],
        'input_tokens': 1000,
        'output_tokens': 500
    }

    graph = build_graph_from_extraction(sample_extraction)
    print(json.dumps(graph, indent=2))