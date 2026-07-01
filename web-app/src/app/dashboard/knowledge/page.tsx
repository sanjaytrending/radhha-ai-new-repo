'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSession } from 'next-auth/react';
import {
  BookOpen, Upload, Search, FileText, Trash2, RefreshCw,
  Download, ChevronDown, ChevronRight, Loader2, CheckCircle2,
  AlertTriangle, XCircle, Clock, Database, FileUp, BarChart3,
  Layers, File, Image, Table, Sparkles, Zap, X, ExternalLink,
  Filter, Eye, Archive
} from 'lucide-react';
import { csrfFetch } from '@/lib/security/csrf-client';

// ── Types ─────────────────────────────────────────────────────────────────

interface KnowledgeDocument {
  id: string;
  title: string;
  type: string;
  file_url: string;
  version: number;
  is_active: boolean;
  uploaded_by: string;
  chunk_count: number;
  created_at: string;
  updated_at: string;
  content?: string;
}

interface UploadResult {
  fileName: string;
  success: boolean;
  documentId?: string;
  error?: string;
  chunks?: number;
}

interface KnowledgeStats {
  total_documents: number;
  total_chunks: number;
  active_documents: number;
  total_embeddings: number;
  search_count_30d: number;
  most_used: Array<{ title: string; count: number }>;
  unused_documents: number;
}

// ── Component ─────────────────────────────────────────────────────────────

export default function KnowledgeManagementPage() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;
  const userRole = (session?.user as any)?.role;

  // State
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState<KnowledgeDocument | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [typeFilter, setTypeFilter] = useState('all');
  const [stats, setStats] = useState<KnowledgeStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);

  // ── Can Manage ──────────────────────────────────────────────────────────
  const canManage = ['Hotel Admin', 'Super Admin', 'Manager'].includes(userRole || '');

  // ── Fetch Documents ────────────────────────────────────────────────────
  const fetchDocuments = useCallback(async () => {
    if (!hotelId) return;
    try {
      const res = await csrfFetch(`/api/knowledge?hotel_id=${hotelId}`);
      const data = await res.json();
      if (data.success) setDocuments(data.documents || []);
    } catch (err) {
      console.error('[Knowledge] Failed to fetch documents:', err);
    } finally {
      setLoading(false);
    }
  }, [hotelId]);

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  // ── Fetch Stats ────────────────────────────────────────────────────────
  const fetchStats = useCallback(async () => {
    if (!hotelId) return;
    setStatsLoading(true);
    try {
      const activeDocs = documents.filter(d => d.is_active);
      const totalChunks = documents.reduce((sum, d) => sum + (d.chunk_count || 0), 0);

      // Count by type
      const active = documents.filter(d => d.is_active).length;

      setStats({
        total_documents: documents.length,
        total_chunks: totalChunks,
        active_documents: active,
        total_embeddings: totalChunks,
        search_count_30d: 0,
        most_used: [],
        unused_documents: 0,
      });
    } catch (err) {
      console.error('[Knowledge] Stats fetch failed:', err);
    } finally {
      setStatsLoading(false);
    }
  }, [documents, hotelId]);

  useEffect(() => {
    if (documents.length > 0) fetchStats();
  }, [documents.length, fetchStats]);

  // ── Upload Handler ─────────────────────────────────────────────────────
  const handleUpload = async (files: FileList | File[]) => {
    if (!hotelId || !canManage) return;
    setUploading(true);
    setUploadErrors([]);
    const totalFiles = files.length;
    let completed = 0;

    for (const file of Array.from(files)) {
      try {
        setUploadProgress(`Uploading ${file.name}... (${completed + 1}/${totalFiles})`);

        const formData = new FormData();
        formData.append('file', file);
        formData.append('title', file.name.replace(/\.[^/.]+$/, ''));
        formData.append('type', getDocType(file.name, file.type));

        const res = await csrfFetch('/api/knowledge/upload', {
          method: 'POST',
          body: formData,
        });

        const data = await res.json();

        if (res.ok && data.success) {
          completed++;
          setUploadProgress(`✅ ${file.name} processed — ${data.details?.chunks_count || 0} chunks, v${data.details?.version || 1}`);
        } else {
          setUploadErrors(prev => [...prev, `${file.name}: ${data.error || 'Upload failed'}`]);
        }
      } catch (err: any) {
        setUploadErrors(prev => [...prev, `${file.name}: ${err.message}`]);
      }
    }

    setUploadProgress(`Completed: ${completed}/${totalFiles} files uploaded successfully.`);
    await fetchDocuments();
    setUploading(false);
    setShowUpload(false);
    setTimeout(() => setUploadProgress(''), 3000);
  };

  // ── Delete Document ────────────────────────────────────────────────────
  const handleDelete = async (docId: string) => {
    if (!confirm('Deactivate this document? It will no longer be used for AI responses.')) return;
    try {
      const res = await csrfFetch(`/api/knowledge?id=${docId}`, { method: 'DELETE' });
      if (res.ok) {
        await fetchDocuments();
      }
    } catch (err) {
      console.error('[Knowledge] Delete failed:', err);
    }
  };

  // ── Search Knowledge ───────────────────────────────────────────────────
  const handleSearch = async () => {
    if (!searchQuery.trim() || !hotelId) return;
    setSearching(true);
    try {
      const res = await csrfFetch('/api/knowledge/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotel_id: hotelId,
          query: searchQuery,
          limit: 10,
          threshold: 0.6,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setSearchResults(data.results || []);
      }
    } catch (err) {
      console.error('[Knowledge] Search failed:', err);
    } finally {
      setSearching(false);
    }
  };

  // ── Helpers ────────────────────────────────────────────────────────────
  const getDocType = (fileName: string, mimeType: string): string => {
    const ext = fileName.split('.').pop()?.toLowerCase();
    if (ext === 'pdf') return 'pdf';
    if (['doc', 'docx'].includes(ext || '')) return 'pdf';
    if (['xls', 'xlsx', 'csv'].includes(ext || '')) return 'csv';
    if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext || '')) return 'image';
    if (ext === 'md') return 'md';
    return 'txt';
  };

  const getFileIcon = (type: string) => {
    switch (type) {
      case 'pdf': return <FileText className="h-4 w-4 text-red-500" />;
      case 'image': return <Image className="h-4 w-4 text-blue-500" />;
      case 'csv': case 'xlsx': return <Table className="h-4 w-4 text-emerald-500" />;
      default: return <File className="h-4 w-4 text-amber-500" />;
    }
  };

  const getStatusBadge = (doc: KnowledgeDocument) => {
    if (!doc.is_active) {
      return <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold bg-neutral-100 text-neutral-500 dark:bg-neutral-900 dark:text-neutral-400">Archived</span>;
    }
    if (doc.chunk_count > 0) {
      return <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"><CheckCircle2 className="h-2.5 w-2.5" /> Active</span>;
    }
    return <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"><Clock className="h-2.5 w-2.5" /> Processing</span>;
  };

  const formatDate = (ts: string) => {
    return new Date(ts).toLocaleDateString('en-IN', {
      day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  // ── Drag & Drop ────────────────────────────────────────────────────────
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(true);
  };
  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
  };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files.length > 0) {
      handleUpload(e.dataTransfer.files);
    }
  };

  // ── Filter Documents ───────────────────────────────────────────────────
  const filteredDocs = documents.filter(doc => {
    if (typeFilter === 'active' && !doc.is_active) return false;
    if (typeFilter === 'archived' && doc.is_active) return false;
    if (typeFilter !== 'all' && typeFilter !== 'active' && typeFilter !== 'archived') {
      if (doc.type !== typeFilter) return false;
    }
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return doc.title.toLowerCase().includes(q);
    }
    return true;
  });

  // ── Render ──────────────────────────────────────────────────────────────
  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Knowledge Management</h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Upload hotel policies, menus, brochures, and operational documents. The AI automatically learns from uploaded content.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={fetchDocuments}
            className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-2 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
          <button
            onClick={() => { setSelectedDoc(null); setShowUpload(!showUpload); }}
            disabled={!canManage}
            className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 hover:bg-neutral-800 dark:hover:bg-neutral-100 px-3.5 py-2 text-xs font-bold transition-colors disabled:opacity-40"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Documents
          </button>
        </div>
      </div>

      {/* ── Upload Panel ────────────────────────────────────────────────── */}
      {showUpload && (
        <div
          ref={dropRef}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`rounded-xl border-2 border-dashed p-8 transition-all ${
            dragOver
              ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/20'
              : 'border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950'
          }`}
        >
          <div className="flex flex-col items-center gap-4">
            <div className="rounded-full bg-indigo-50 dark:bg-indigo-950/30 p-4">
              <FileUp className="h-8 w-8 text-indigo-500" />
            </div>
            <div className="text-center">
              <p className="text-sm font-semibold text-neutral-900 dark:text-white">
                Drag & drop documents here
              </p>
              <p className="text-xs text-neutral-500 mt-1">
                or click to browse — PDF, DOCX, TXT, CSV, Markdown, Excel, Images
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.doc,.txt,.csv,.xls,.xlsx,.md,.png,.jpg,.jpeg,.gif,.webp"
              onChange={e => e.target.files && handleUpload(e.target.files)}
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold transition-colors disabled:opacity-50"
            >
              {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileUp className="h-3.5 w-3.5" />}
              {uploading ? 'Uploading...' : 'Browse Files'}
            </button>
            <p className="text-[9px] text-neutral-400">Maximum file size: 10MB per file</p>
          </div>

          {/* Upload Progress */}
          {uploadProgress && (
            <div className="mt-4 p-3 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
              <div className="flex items-center gap-2">
                {uploading ? (
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                )}
                <span className="text-xs text-neutral-600 dark:text-neutral-400">{uploadProgress}</span>
              </div>
              {uploadErrors.length > 0 && (
                <div className="mt-2 space-y-1">
                  {uploadErrors.map((err, i) => (
                    <div key={i} className="flex items-start gap-1.5 text-[10px] text-red-500">
                      <XCircle className="h-3 w-3 mt-0.5 shrink-0" />
                      <span>{err}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── Stats Cards ────────────────────────────────────────────────── */}
      <div className="grid gap-3 grid-cols-2 sm:grid-cols-4 lg:grid-cols-6">
        {[
          { label: 'Documents', value: stats?.total_documents || 0, icon: <FileText className="h-4 w-4" />, color: 'text-indigo-500' },
          { label: 'Active', value: stats?.active_documents || 0, icon: <CheckCircle2 className="h-4 w-4" />, color: 'text-emerald-500' },
          { label: 'Total Chunks', value: stats?.total_chunks || 0, icon: <Layers className="h-4 w-4" />, color: 'text-blue-500' },
          { label: 'Embeddings', value: stats?.total_embeddings || 0, icon: <Database className="h-4 w-4" />, color: 'text-violet-500' },
          { label: 'Searches (30d)', value: stats?.search_count_30d || 0, icon: <Search className="h-4 w-4" />, color: 'text-amber-500' },
          { label: 'Unused Files', value: stats?.unused_documents || 0, icon: <Archive className="h-4 w-4" />, color: 'text-neutral-500' },
        ].map((card, i) => (
          <div key={i} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-3 shadow-xs">
            <div className="flex items-center justify-between text-neutral-400 mb-1">
              <span className="text-[9px] font-semibold uppercase tracking-wider">{card.label}</span>
              <span className={card.color}>{card.icon}</span>
            </div>
            <div className={`text-lg font-bold ${card.color}`}>{card.value}</div>
          </div>
        ))}
      </div>

      {/* ── Knowledge Search ────────────────────────────────────────────── */}
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-neutral-200 dark:border-neutral-800">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-3">Search Knowledge Base</h2>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-neutral-400" />
              <input
                type="text"
                placeholder="Search your knowledge documents..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleSearch()}
                className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
              />
            </div>
            <button
              onClick={handleSearch}
              disabled={searching || !searchQuery.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold transition-colors disabled:opacity-40"
            >
              {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
              Search
            </button>
          </div>
        </div>

        {/* Search Results */}
        {searchResults.length > 0 && (
          <div className="divide-y divide-neutral-100 dark:divide-neutral-900">
            {searchResults.map((result, i) => (
              <div key={i} className="p-4 hover:bg-neutral-50 dark:hover:bg-neutral-900/30 transition-colors">
                <div className="flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`text-[10px] px-1.5 py-0.5 rounded font-mono font-bold ${
                        result.score >= 0.8
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400'
                          : result.score >= 0.7
                            ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400'
                            : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-900 dark:text-neutral-400'
                      }`}>
                        {(result.score * 100).toFixed(0)}% match
                      </span>
                      <span className="text-[10px] text-neutral-400 font-mono">{result.document_name}</span>
                      {result.version && (
                        <span className="text-[9px] text-neutral-400 font-mono">v{result.version}</span>
                      )}
                    </div>
                    <p className="text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed line-clamp-3">
                      {result.content}
                    </p>
                    <div className="flex items-center gap-2 mt-2 text-[9px] text-neutral-400 font-mono">
                      <span>Chunk #{result.chunk_index}</span>
                      {result.source_type && (
                        <><span>·</span><span>{result.source_type}</span></>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Document List ──────────────────────────────────────────────── */}
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-xs overflow-hidden">
        {/* Filter Bar */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-200 dark:border-neutral-800">
          <div className="flex items-center gap-1.5">
            <Filter className="h-3.5 w-3.5 text-neutral-400" />
            {['all', 'active', 'archived', 'pdf', 'image', 'csv', 'txt'].map(type => (
              <button
                key={type}
                onClick={() => setTypeFilter(type)}
                className={`rounded-full px-2.5 py-1 text-[9px] font-semibold uppercase transition-colors ${
                  typeFilter === type
                    ? 'bg-indigo-600 text-white'
                    : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
                }`}
              >
                {type}
              </button>
            ))}
          </div>
          <span className="text-[10px] text-neutral-400 font-mono">{filteredDocs.length} documents</span>
        </div>

        {/* Document Table */}
        {loading ? (
          <div className="flex h-48 items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-neutral-400" />
            <span className="ml-2 text-sm text-neutral-500">Loading documents...</span>
          </div>
        ) : filteredDocs.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 gap-3">
            <BookOpen className="h-8 w-8 text-neutral-300" />
            <p className="text-sm text-neutral-500">
              {searchQuery || typeFilter !== 'all' ? 'No documents match your filters' : 'No documents uploaded yet'}
            </p>
            {!searchQuery && typeFilter === 'all' && canManage && (
              <button
                onClick={() => setShowUpload(true)}
                className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold hover:underline flex items-center gap-1"
              >
                <Upload className="h-3 w-3" /> Upload your first document
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-neutral-100 dark:divide-neutral-900">
            {filteredDocs.map(doc => (
              <div
                key={doc.id}
                className={`p-4 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-900/30 ${
                  !doc.is_active ? 'opacity-60' : ''
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="mt-0.5">{getFileIcon(doc.type)}</div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sm font-bold text-neutral-900 dark:text-white truncate">
                          {doc.title}
                        </span>
                        {getStatusBadge(doc)}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {canManage && doc.is_active && (
                          <button
                            onClick={() => handleDelete(doc.id)}
                            className="rounded-lg p-1.5 text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 transition-colors"
                            title="Deactivate document"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {doc.file_url && (
                          <a
                            href={doc.file_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded-lg p-1.5 text-neutral-400 hover:text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-950/20 transition-colors"
                            title="View file"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 mt-1.5 text-[10px] text-neutral-400 font-mono">
                      <span>v{doc.version}</span>
                      <span>·</span>
                      <span>{doc.chunk_count} chunks</span>
                      <span>·</span>
                      <span>{formatDate(doc.created_at)}</span>
                      {doc.uploaded_by && (
                        <>
                          <span>·</span>
                          <span>by {doc.uploaded_by.substring(0, 8)}</span>
                        </>
                      )}
                    </div>
                    {/* Document Content Preview (truncated) */}
                    {doc.content && (
                      <details className="mt-2">
                        <summary className="text-[10px] text-indigo-500 cursor-pointer hover:text-indigo-600 font-semibold inline-flex items-center gap-1">
                          <ChevronRight className="h-3 w-3" />
                          Preview content
                        </summary>
                        <p className="text-[10px] text-neutral-500 mt-1 leading-relaxed line-clamp-5 whitespace-pre-wrap">
                          {doc.content.substring(0, 500)}
                        </p>
                      </details>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Info Section ────────────────────────────────────────────────── */}
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs">
        <div className="flex items-center gap-2 mb-3">
          <Sparkles className="h-4 w-4 text-indigo-500" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">How Knowledge Management Works</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="text-xs text-neutral-600 dark:text-neutral-400 space-y-1">
            <p className="font-bold text-neutral-900 dark:text-white flex items-center gap-1">
              <Upload className="h-3 w-3" /> 1. Upload
            </p>
            <p>Upload PDFs, menus, policies, or any hotel documents. Supports versioning — uploading a newer version automatically replaces the old one.</p>
          </div>
          <div className="text-xs text-neutral-600 dark:text-neutral-400 space-y-1">
            <p className="font-bold text-neutral-900 dark:text-white flex items-center gap-1">
              <Database className="h-3 w-3" /> 2. Process
            </p>
            <p>The system automatically extracts text, chunks it into segments, generates vector embeddings, and stores them in the knowledge base.</p>
          </div>
          <div className="text-xs text-neutral-600 dark:text-neutral-400 space-y-1">
            <p className="font-bold text-neutral-900 dark:text-white flex items-center gap-1">
              <Zap className="h-3 w-3" /> 3. Respond
            </p>
            <p>The AI automatically retrieves and uses the most relevant knowledge when answering guest questions — no manual training required.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
