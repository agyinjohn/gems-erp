'use client';
import type { ReactNode } from 'react';
import { Pencil, Trash2, RotateCcw } from 'lucide-react';

/**
 * The edit and delete buttons at the end of a row, the same on every list:
 * a pencil to edit, a bin to delete (or a restore arrow for an archived
 * record). A button the user has no right to is not shown.
 */
export default function RowActions({
  onEdit, onDelete, onRestore, canEdit = true, canDelete = true, label = '', deleteTitle = 'Delete', children,
}: {
  onEdit?: () => void;
  onDelete?: () => void;
  onRestore?: () => void;
  canEdit?: boolean;
  canDelete?: boolean;
  /** What the row is, for screen readers: "Edit Rice 5kg". */
  label?: string;
  deleteTitle?: string;
  /** Other buttons for this row, shown before edit and delete. */
  children?: ReactNode;
}) {
  const named = (verb: string) => (label ? `${verb} ${label}` : verb);
  return (
    <div className="flex items-center justify-end gap-1">
      {children}
      {onEdit && canEdit && (
        <button type="button" onClick={onEdit} title="Edit" aria-label={named('Edit')}
          className="p-1.5 rounded-lg text-[#0D3B6E] transition-colors hover:bg-[#0D3B6E]/8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D3B6E]/30">
          <Pencil className="w-4 h-4" />
        </button>
      )}
      {onRestore && canEdit && (
        <button type="button" onClick={onRestore} title="Restore" aria-label={named('Restore')}
          className="p-1.5 rounded-lg text-emerald-600 transition-colors hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300">
          <RotateCcw className="w-4 h-4" />
        </button>
      )}
      {onDelete && canDelete && (
        <button type="button" onClick={onDelete} title={deleteTitle} aria-label={named(deleteTitle)}
          className="p-1.5 rounded-lg text-red-500 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300">
          <Trash2 className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
