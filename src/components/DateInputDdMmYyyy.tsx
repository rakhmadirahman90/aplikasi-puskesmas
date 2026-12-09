/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef } from 'react';
import { Calendar } from 'lucide-react';
import { formatDateDdMmYyyy } from '../utils/dateFormat';

interface DateInputDdMmYyyyProps {
  value: string;
  onChange: (isoDate: string) => void;
  id?: string;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  min?: string;
  max?: string;
}

/**
 * Komponen input tanggal yang SELALU menampilkan format Tanggal/Bulan/Tahun (DD/MM/YYYY)
 * tanpa terpengaruh pengaturan bahasa browser (yang sering menampilkan Bulan/Tanggal/Tahun).
 */
export default function DateInputDdMmYyyy({
  value,
  onChange,
  id,
  required,
  disabled,
  placeholder = 'hh/bb/tttt',
  className = '',
  min,
  max
}: DateInputDdMmYyyyProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const formattedDisplay = value ? formatDateDdMmYyyy(value) : '';

  const handleOpenPicker = () => {
    if (disabled || !inputRef.current) return;
    try {
      if (typeof (inputRef.current as any).showPicker === 'function') {
        (inputRef.current as any).showPicker();
      } else {
        inputRef.current.focus();
      }
    } catch {
      inputRef.current.focus();
    }
  };

  return (
    <div
      onClick={handleOpenPicker}
      className={`relative flex items-center justify-between gap-2 select-none cursor-pointer ${
        disabled ? 'opacity-60 cursor-not-allowed' : ''
      } ${className}`}
      title="Format Tanggal/Bulan/Tahun (DD/MM/YYYY) — Klik untuk memilih tanggal"
    >
      <span
        className={`font-mono tracking-tight truncate ${
          formattedDisplay ? 'text-current font-semibold' : 'text-slate-400 font-normal'
        }`}
      >
        {formattedDisplay || placeholder}
      </span>
      <span className="inline-flex items-center gap-1 shrink-0 text-slate-400 pointer-events-none">
        <span className="text-[9px] font-sans font-semibold uppercase tracking-wider px-1 py-0.5 rounded bg-slate-100 text-slate-500">
          hr/bln/thn
        </span>
        <Calendar className="w-3.5 h-3.5 text-slate-500" />
      </span>

      <input
        ref={inputRef}
        type="date"
        id={id}
        value={value || ''}
        min={min}
        max={max}
        required={required}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onClick={(e) => {
          e.stopPropagation();
          try {
            if (typeof (e.currentTarget as any).showPicker === 'function') {
              (e.currentTarget as any).showPicker();
            }
          } catch {
            // ignore
          }
        }}
        aria-label="Pilih Tanggal (Format Tanggal/Bulan/Tahun)"
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
      />
    </div>
  );
}
