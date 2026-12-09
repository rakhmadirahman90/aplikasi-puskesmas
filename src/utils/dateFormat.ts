/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Mengubah string tanggal ISO (YYYY-MM-DD) menjadi format Tanggal/Bulan/Tahun (DD/MM/YYYY).
 * Contoh: "2026-12-09" -> "09/12/2026"
 */
export function formatDateDdMmYyyy(dateStr?: string | null): string {
  if (!dateStr) return '-';
  const trimmed = String(dateStr).trim();
  if (!trimmed) return '-';

  // Jika format YYYY-MM-DD atau ISO timestamp YYYY-MM-DDTHH:mm:ss
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const [, year, month, day] = isoMatch;
    return `${day}/${month}/${year}`;
  }

  // Jika sudah DD/MM/YYYY
  const dmyMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (dmyMatch) {
    return trimmed;
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const day = String(parsed.getDate()).padStart(2, '0');
    const month = String(parsed.getMonth() + 1).padStart(2, '0');
    const year = parsed.getFullYear();
    return `${day}/${month}/${year}`;
  }

  return trimmed;
}
