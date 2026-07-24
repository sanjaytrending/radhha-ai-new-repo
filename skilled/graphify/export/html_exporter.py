#!/usr/bin/env python3
"""
HTML Exporter for Graphify Skill

Generates an interactive HTML graph visualization from graph data.
"""

import json
from pathlib import Path
from typing import Dict, Any, Optional
from collections import defaultdict


def generate_html(graph: Dict[str, Any], title: str = "Graphify Knowledge Graph") -> str:
    """Generate HTML string with interactive graph visualization"""

    # Prepare data for the visualization
    nodes = graph.get('nodes', [])
    edges = graph.get('edges', [])
    communities = graph.get('communities', {})
    labels = graph.get('labels', {})

    # Create node styles based on communities
    node_styles = []
    for node in nodes:
        node_id = node.get('id', '')
        community = communities.get(node_id, 0)
        color = get_color_for_community(community)
        node_styles.append({
            'id': node_id,
            'label': node.get('title', node.get('nodeTitle', '')),
            'color': color,
            'group': community
        })

    # Prepare edges in D3 format
    d3_links = []
    for edge in edges:
        d3_links.append({
            'source': edge.get('source'),
            'target': edge.get('target'),
            'type': edge.get('type', 'related_to')
        })

    html = f"""<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>{title}</title>
    <style>
        body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 0; padding: 0; }}
        #graph-container {{ width: 100vw; height: 100vh; position: relative; }}
        .node {{ cursor: pointer; }}
        .node circle {{ stroke: #fff; stroke-width: 2px; }}
        .link {{ stroke: #999; stroke-opacity: 0.6; }}
        .node text {{ font-size: 12px; pointer-events: none; }}
        .community-legend {{ position: absolute; top: 10px; left: 10px; background: white; padding: 10px; border-radius: 5px; box-shadow: 0 2px 5px rgba(0,0,0,0.2); }}
        .legend-item {{ display: flex; align-items: center; margin: 5px 0; }}
        .legend-color {{ width: 12px; height: 12px; border-radius: 3px; margin-right: 8px; }}
        .tooltip {{ position: absolute; background: white; border: 1px solid #ccc; padding: 10px; border-radius: 5px; box-shadow: 0 2px 5px rgba(0,0,0,0.2); pointer-events: none; opacity: 0; }}
    </style>
    <script src="https://d3js.org/d3.v7.min.js"></script>
</head>
<body>
    <div id="graph-container">
        <div class="community-legend" id="legend"></div>
        <div class="tooltip" id="tooltip"></div>
    </div>

    <script>
        const graphData = {json.dumps({'nodes': node_styles, 'links': d3_links})};
        const communities = {json.dumps(labels)};

        const width = window.innerWidth;
        const height = window.innerHeight;

        const svg = d3.select('#graph-container')
            .append('svg')
            .attr('width', width)
            .attr('height', height);

        const container = svg.append('g');

        // Zoom behavior
        const zoom = d3.zoom()
            .scaleExtent([0.1, 4])
            .on('zoom', (event) => container.attr('transform', event.transform));
        svg.call(zoom);

        // Create links
        const link = container.append('g')
            .selectAll('line')
            .data(graphData.links)
            .enter().append('line')
            .attr('class', 'link')
            .attr('stroke-width', 1);

        // Create nodes
        const node = container.append('g')
            .selectAll('g')
            .data(graphData.nodes)
            .enter().append('g')
            .attr('class', 'node')
            .call(d3.drag()
                .on('start', dragstarted)
                .on('drag', dragged)
                .on('end', dragended));

        node.append('circle')
            .attr('r', 8)
            .style('fill', d => d.color);

        node.append('text')
            .attr('dy', -12)
            .text(d => d.label);

        // Tooltip
        const tooltip = d3.select('#tooltip');
        node.on('mouseover', (event, d) => {{
            tooltip.style('opacity', 1)
                .html(`<strong>${{d.label}}</strong><br>Type: ${{d.group}}<br>ID: ${{d.id}}`);
        }})
        .on('mousemove', (event) => {{
            tooltip.style('left', (event.pageX + 10) + 'px')
                .style('top', (event.pageY - 10) + 'px');
        }})
        .on('mouseout', () => tooltip.style('opacity', 0));

        // Force simulation
        const simulation = d3.forceSimulation(graphData.nodes)
            .force('link', d3.forceLink(graphData.links).id(d => d.id).distance(100))
            .force('charge', d3.forceManyBody().strength(-300))
            .force('center', d3.forceCenter(width / 2, height / 2));

        simulation.on('tick', () => {{
            link.attr('x1', d => d.source.x)
                .attr('y1', d => d.source.y)
                .attr('x2', d => d.target.x)
                .attr('y2', d => d.target.y);

            node.attr('transform', d => `translate(${{d.x}},${{d.y}})`);
        }});

        // Build legend
        const legend = d3.select('#legend');
        Object.entries(communities).forEach(([id, name]) => {{
            const item = legend.append('div').attr('class', 'legend-item');
            item.append('div').attr('class', 'legend-color').style('background-color', get_color_for_community(id));
            item.append('span').text(name);
        }});

        function get_color_for_community(communityId) {{
            const colors = ['#e6194b', '#3cb44b', '#ffe119', '#4363d8', '#f58231',
                           '#911eb4', '#46f0f0', '#f032e6', '#bcf60c', '#fabebe'];
            return colors[communityId % colors.length];
        }}

        function dragstarted(event, d) {{
            if (!event.active) simulation.alphaTarget(0.3).restart();
            d.fx = d.x;
            d.fy = d.y;
        }}

        function dragged(event, d) {{
            d.fx = event.x;
            d.fy = event.y;
        }}

        function dragended(event, d) {{
            if (!event.active) simulation.alphaTarget(0);
            d.fx = null;
            d.fy = null;
        }}
    </script>
</body>
</html>"""

    return html


def get_color_for_community(community_id: int) -> str:
    """Get a color for a community ID"""
    colors = ['#e6194b', '#3cb44b', '#ffe119', '#4363d8', '#f58231',
              '#911eb4', '#46f0f0', '#f032e6', '#bcf60c', '#fabebe']
    return colors[community_id % len(colors)]


def export_html(graph: Dict[str, Any], output_path: Path, title: str = "Knowledge Graph") -> bool:
    """Export graph to HTML file"""
    try:
        html = generate_html(graph, title)
        output_path.write_text(html, encoding='utf-8')
        return True
    except Exception as e:
        print(f"HTML export error: {e}")
        return False


if __name__ == '__main__':
    # Test with sample data
    sample_graph = {
        'nodes': [
            {'id': 'n1', 'title': 'Authentication', 'type': 'Concept'},
            {'id': 'n2', 'title': 'Database', 'type': 'Concept'},
            {'id': 'n3', 'title': 'Password Policy', 'type': 'Concept'}
        ],
        'edges': [
            {'source': 'n1', 'target': 'n2'},
            {'source': 'n1', 'target': 'n3'}
        ],
        'communities': {'n1': 0, 'n2': 1, 'n3': 0},
        'labels': {0: 'Security', 1: 'Data'}
    }

    html = generate_html(sample_graph, "Test Graph")
    print(html[:500])  # Print first 500 characters