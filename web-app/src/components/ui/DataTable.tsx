import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Search, RefreshCw } from 'lucide-react';

interface Column<T> {
  header: string;
  accessorKey: keyof T | ((row: T) => React.ReactNode);
  sortable?: boolean;
  className?: string;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  data: T[];
  searchPlaceholder?: string;
  searchKey?: keyof T;
  onRefresh?: () => void;
  isLoading?: boolean;
}

export default function DataTable<T extends { id: string | number }>({
  columns,
  data,
  searchPlaceholder = 'Search records...',
  searchKey,
  onRefresh,
  isLoading = false
}: DataTableProps<T>) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState<keyof T | null>(null);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const itemsPerPage = 8;

  // Search filtering
  const filteredData = data.filter((item) => {
    if (!searchQuery.trim() || !searchKey) return true;
    const value = item[searchKey];
    if (typeof value === 'string') {
      return value.toLowerCase().includes(searchQuery.toLowerCase());
    }
    return false;
  });

  // Sorting
  const handleSort = (key: keyof T) => {
    if (sortKey === key) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortOrder('asc');
    }
  };

  const sortedData = [...filteredData].sort((a, b) => {
    if (!sortKey) return 0;
    const valA = a[sortKey];
    const valB = b[sortKey];
    
    if (typeof valA === 'string' && typeof valB === 'string') {
      return sortOrder === 'asc' 
        ? valA.localeCompare(valB) 
        : valB.localeCompare(valA);
    }
    if (typeof valA === 'number' && typeof valB === 'number') {
      return sortOrder === 'asc' ? valA - valB : valB - valA;
    }
    return 0;
  });

  // Pagination
  const totalPages = Math.ceil(sortedData.length / itemsPerPage);
  const paginatedData = sortedData.slice((page - 1) * itemsPerPage, page * itemsPerPage);

  return (
    <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm overflow-hidden">
      
      {/* Table Controls (Search & Refresh) */}
      {(searchKey || onRefresh) && (
        <div className="flex items-center justify-between p-4 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-950/20 gap-4">
          {searchKey && (
            <div className="relative max-w-xs w-full">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-neutral-400" />
              <input
                type="text"
                placeholder={searchPlaceholder}
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                className="w-full bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl pl-9 pr-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
              />
            </div>
          )}
          {onRefresh && (
            <button
              onClick={onRefresh}
              disabled={isLoading}
              className="rounded-lg p-2 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors text-neutral-500 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>
      )}

      {/* Table element */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400 uppercase tracking-wider text-[10px] font-bold bg-neutral-50/30 dark:bg-neutral-950/10">
              {columns.map((col, idx) => (
                <th key={idx} className={`px-5 py-3.5 font-bold ${col.className || ''}`}>
                  {col.sortable && typeof col.accessorKey === 'string' ? (
                    <button
                      onClick={() => handleSort(col.accessorKey as keyof T)}
                      className="flex items-center gap-1 hover:text-neutral-900 dark:hover:text-white transition-colors"
                    >
                      {col.header}
                      {sortKey === col.accessorKey ? (
                        sortOrder === 'asc' ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />
                      ) : null}
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-150 dark:divide-neutral-800/60 text-neutral-700 dark:text-neutral-300">
            {isLoading ? (
              <tr>
                <td colSpan={columns.length} className="px-5 py-8 text-center text-neutral-400 font-mono">
                  Loading records...
                </td>
              </tr>
            ) : paginatedData.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-5 py-8 text-center text-neutral-400">
                  No records found.
                </td>
              </tr>
            ) : (
              paginatedData.map((row) => (
                <tr key={row.id} className="hover:bg-neutral-50/30 dark:hover:bg-neutral-900/10 transition-colors">
                  {columns.map((col, idx) => {
                    const renderCell = () => {
                      if (typeof col.accessorKey === 'function') {
                        return col.accessorKey(row);
                      }
                      const val = row[col.accessorKey as keyof T];
                      return val !== undefined && val !== null ? String(val) : '-';
                    };
                    return (
                      <td key={idx} className={`px-5 py-3 ${col.className || ''}`}>
                        {renderCell()}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Table Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-5 py-3 border-t border-neutral-250 dark:border-neutral-800 bg-neutral-50/30 dark:bg-neutral-950/10">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 py-1 text-[10px] font-bold tracking-tight hover:bg-neutral-50 dark:hover:bg-neutral-900 disabled:opacity-30 text-neutral-600 dark:text-neutral-400 transition-colors"
          >
            Previous
          </button>
          <span className="text-[10px] font-bold text-neutral-400 tracking-wider">
            Page {page} of {totalPages}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 py-1 text-[10px] font-bold tracking-tight hover:bg-neutral-50 dark:hover:bg-neutral-900 disabled:opacity-30 text-neutral-600 dark:text-neutral-400 transition-colors"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
