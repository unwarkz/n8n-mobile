import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Activity,
  Edit2,
  Save,
  X,
  Box,
  Tags,
  Settings,
} from 'lucide-react';
import { Background, Controls, MarkerType, ReactFlow } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { formatDistanceToNow } from 'date-fns';
import { api } from '../api';

function JsonEditor({
  label,
  value,
  onChange,
  rows = 10,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
}) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-neutral-700 mb-1">{label}</span>
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={rows}
        spellCheck={false}
        className="w-full px-3 py-2 border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500 font-mono text-xs bg-neutral-950 text-neutral-100"
      />
    </label>
  );
}

export default function WorkflowDetailScreen() {
  const { workflowId } = useParams();
  const navigate = useNavigate();
  const [workflow, setWorkflow] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [active, setActive] = useState(false);
  const [nodesJson, setNodesJson] = useState('[]');
  const [connectionsJson, setConnectionsJson] = useState('{}');
  const [settingsJson, setSettingsJson] = useState('{}');

  const fetchWorkflow = async () => {
    if (!workflowId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getWorkflow(workflowId);
      setWorkflow(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWorkflow();
  }, [workflowId]);

  const graph = useMemo(() => {
    if (!workflow?.nodes) return { nodes: [], edges: [] };

    const nodes = workflow.nodes.map((node: any, index: number) => ({
      id: node.name || node.id || `node-${index}`,
      type: 'default',
      position: {
        x: Number(node.position?.[0] ?? index * 220),
        y: Number(node.position?.[1] ?? 100),
      },
      data: {
        label: (
          <div className="text-center max-w-36">
            <div className="font-semibold text-xs truncate">{node.name || 'Unnamed node'}</div>
            <div className="text-[9px] text-neutral-500 truncate">
              {String(node.type || '').replace('n8n-nodes-base.', '')}
            </div>
          </div>
        ),
      },
    }));

    const edges: any[] = [];
    Object.entries(workflow.connections || {}).forEach(([source, sourceConnections]: [string, any]) => {
      Object.entries(sourceConnections || {}).forEach(([connectionType, outputs]: [string, any]) => {
        (outputs || []).forEach((output: any[], outputIndex: number) => {
          (output || []).forEach((connection: any) => {
            edges.push({
              id: `${source}-${connection.node}-${connectionType}-${outputIndex}-${edges.length}`,
              source,
              target: connection.node,
              type: 'smoothstep',
              animated: workflow.active,
              label: connectionType === 'main' ? '' : connectionType,
              markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14 },
            });
          });
        });
      });
    });

    return { nodes, edges };
  }, [workflow]);

  const beginEdit = () => {
    if (!workflow) return;
    setName(workflow.name || '');
    setActive(Boolean(workflow.active));
    setNodesJson(JSON.stringify(workflow.nodes || [], null, 2));
    setConnectionsJson(JSON.stringify(workflow.connections || {}, null, 2));
    setSettingsJson(JSON.stringify(workflow.settings || {}, null, 2));
    setEditing(true);
  };

  const saveWorkflow = async () => {
    if (!workflowId) return;
    setSaving(true);
    setError(null);

    try {
      const parsedNodes = JSON.parse(nodesJson);
      const parsedConnections = JSON.parse(connectionsJson);
      const parsedSettings = JSON.parse(settingsJson);
      if (!Array.isArray(parsedNodes)) throw new Error('Nodes must be a JSON array.');
      if (!parsedConnections || Array.isArray(parsedConnections) || typeof parsedConnections !== 'object') {
        throw new Error('Connections must be a JSON object.');
      }
      for (const [source, sourceConnections] of Object.entries(parsedConnections)) {
        if (!sourceConnections || Array.isArray(sourceConnections) || typeof sourceConnections !== 'object') {
          throw new Error(`Connections for "${source}" must be an object of output arrays.`);
        }
        for (const [type, outputs] of Object.entries(sourceConnections)) {
          if (!Array.isArray(outputs)) {
            throw new Error(`Connections for "${source}" / "${type}" must be an array of outputs.`);
          }
          for (const [index, output] of outputs.entries()) {
            if (output === null) continue;
            if (!Array.isArray(output)) {
              throw new Error(`Connections for "${source}" / "${type}" output ${index} must be an array or null.`);
            }
            for (const connection of output) {
              if (!connection || Array.isArray(connection) || typeof connection !== 'object' ||
                  typeof connection.node !== 'string' || !connection.node ||
                  typeof connection.type !== 'string' || !connection.type ||
                  !Number.isInteger(connection.index) || connection.index < 0) {
                throw new Error(`Connections for "${source}" / "${type}" output ${index} must contain objects with a node, type, and non-negative integer index.`);
              }
            }
          }
        }
      }
      if (!parsedSettings || Array.isArray(parsedSettings) || typeof parsedSettings !== 'object') {
        throw new Error('Settings must be a JSON object.');
      }

      const updated = await api.updateWorkflow(workflowId, {
        name: name.trim(),
        nodes: parsedNodes,
        connections: parsedConnections,
        settings: parsedSettings,
      });

      if (Boolean(updated.active) !== active) {
        if (active) await api.activateWorkflow(workflowId);
        else await api.deactivateWorkflow(workflowId);
      }

      setEditing(false);
      await fetchWorkflow();
    } catch (err: any) {
      setError(err.message || 'Failed to save workflow');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-orange-500" />
      </div>
    );
  }

  if (!workflow) {
    return (
      <div className="p-4">
        <button onClick={() => navigate('/workflows')} className="flex items-center gap-2 text-neutral-500 mb-4">
          <ArrowLeft size={18} /> Workflows
        </button>
        {error && (
          <div className="p-4 bg-red-50 border border-red-100 rounded-xl text-red-700 text-sm flex gap-2">
            <AlertCircle size={18} className="shrink-0" /> {error}
          </div>
        )}
      </div>
    );
  }

  if (editing) {
    return (
      <div className="p-4 space-y-4 pb-8">
        <div className="flex items-center justify-between">
          <button onClick={() => setEditing(false)} className="flex items-center gap-2 text-neutral-500">
            <X size={18} /> Cancel
          </button>
          <h2 className="font-bold">Edit Workflow</h2>
          <button
            onClick={saveWorkflow}
            disabled={saving || !name.trim()}
            className="flex items-center gap-1 text-orange-600 font-medium disabled:opacity-50"
          >
            {saving ? <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-orange-500" /> : <Save size={18} />}
            Save
          </button>
        </div>

        {error && (
          <div className="p-3 bg-red-50 border border-red-100 rounded-lg text-red-700 text-sm flex gap-2">
            <AlertCircle size={16} className="shrink-0" /> {error}
          </div>
        )}

        <div className="bg-white p-4 rounded-xl border border-neutral-200 space-y-4">
          <label className="block">
            <span className="block text-sm font-medium text-neutral-700 mb-1">Name</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="w-full px-3 py-2 border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </label>
          <label className="flex items-center justify-between">
            <span className="text-sm font-medium text-neutral-700">Workflow active</span>
            <input
              type="checkbox"
              checked={active}
              onChange={(event) => setActive(event.target.checked)}
              className="w-5 h-5 accent-orange-500"
            />
          </label>
        </div>

        <div className="bg-white p-4 rounded-xl border border-neutral-200 space-y-4">
          <JsonEditor label="Nodes (JSON)" value={nodesJson} onChange={setNodesJson} rows={14} />
          <JsonEditor label="Connections (JSON)" value={connectionsJson} onChange={setConnectionsJson} rows={10} />
          <JsonEditor label="Settings (JSON)" value={settingsJson} onChange={setSettingsJson} rows={6} />
        </div>

        <p className="text-xs text-neutral-500 px-1">
          Editing is constrained to the n8n Public API payload. Changing node structure or credentials can invalidate a workflow.
        </p>
      </div>
    );
  }

  return (
    <div className="p-4 space-y-4 pb-8">
      <div className="flex items-center justify-between">
        <Link to="/workflows" className="flex items-center gap-2 text-neutral-500">
          <ArrowLeft size={18} /> Workflows
        </Link>
        <button
          onClick={beginEdit}
          className="flex items-center gap-2 px-3 py-2 bg-neutral-900 text-white rounded-lg text-sm font-medium"
        >
          <Edit2 size={15} /> Edit
        </button>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-100 rounded-lg text-red-700 text-sm flex gap-2">
          <AlertCircle size={16} className="shrink-0" /> {error}
        </div>
      )}

      <div className="bg-white p-4 rounded-xl border border-neutral-200">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">{workflow.name}</h2>
            <p className="text-xs text-neutral-500 mt-1">
              Updated {workflow.updatedAt ? formatDistanceToNow(new Date(workflow.updatedAt), { addSuffix: true }) : 'unknown'}
            </p>
          </div>
          <span className={`px-2 py-1 rounded-full text-xs font-medium ${workflow.active ? 'bg-green-100 text-green-700' : 'bg-neutral-100 text-neutral-600'}`}>
            {workflow.active ? 'Active' : 'Disabled'}
          </span>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-neutral-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-neutral-200 flex items-center justify-between">
          <h3 className="font-semibold text-sm">Workflow canvas</h3>
          <span className="text-xs text-neutral-500">{workflow.nodes?.length || 0} nodes</span>
        </div>
        <div className="h-72">
          {graph.nodes.length > 0 ? (
            <ReactFlow
              nodes={graph.nodes}
              edges={graph.edges}
              fitView
              nodesDraggable={false}
              nodesConnectable={false}
              elementsSelectable={false}
              panOnDrag
              minZoom={0.35}
            >
              <Background />
              <Controls showInteractive={false} />
            </ReactFlow>
          ) : (
            <div className="h-full flex items-center justify-center text-sm text-neutral-500">No nodes</div>
          )}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-neutral-200 divide-y divide-neutral-100">
        <div className="p-4 flex items-center gap-3">
          <Box size={18} className="text-blue-500" />
          <div>
            <p className="text-xs text-neutral-500">Nodes</p>
            <p className="text-sm font-medium">{workflow.nodes?.length || 0}</p>
          </div>
        </div>
        <div className="p-4 flex items-center gap-3">
          <Tags size={18} className="text-amber-500" />
          <div>
            <p className="text-xs text-neutral-500">Tags</p>
            <p className="text-sm font-medium">
              {workflow.tags?.map((tag: any) => tag.name || tag).join(', ') || 'None'}
            </p>
          </div>
        </div>
        <div className="p-4 flex items-center gap-3">
          <Settings size={18} className="text-neutral-500" />
          <div>
            <p className="text-xs text-neutral-500">Settings</p>
            <p className="text-sm font-medium">{workflow.settings ? 'Configured' : 'Default'}</p>
          </div>
        </div>
      </div>

      <Link
        to={`/executions?workflowId=${workflowId}`}
        className="w-full flex items-center justify-center gap-2 py-3 bg-white border border-neutral-200 rounded-xl text-sm font-medium"
      >
        <Activity size={17} /> View execution history
      </Link>
    </div>
  );
}
