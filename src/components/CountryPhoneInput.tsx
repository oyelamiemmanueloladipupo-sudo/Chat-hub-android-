import React, { useMemo, useState } from 'react';
import { ChevronDown, Globe, Search, X } from 'lucide-react';
import {
  COUNTRIES,
  Country,
  formatInternationalPhone,
  getCountryFromPhone,
} from '../lib/countries';

interface CountryPhoneInputProps {
  country: Country;
  onCountryChange: (country: Country) => void;
  value: string;
  onChange: (fullOrLocal: string) => void;
  required?: boolean;
  placeholder?: string;
  showPreview?: boolean;
  label?: string;
}

export const CountryPhoneInput: React.FC<CountryPhoneInputProps> = ({
  country,
  onCountryChange,
  value,
  onChange,
  required,
  placeholder = 'Phone number',
  showPreview = false,
  label,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const filteredCountries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COUNTRIES;
    return COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.dialCode.includes(q) ||
        c.iso.toLowerCase().includes(q),
    );
  }, [query]);

  const handleNumberChange = (raw: string) => {
    // Auto-switch country if user pastes or types a full international "+..." number
    if (raw.trim().startsWith('+')) {
      const cleaned = raw.trim().replace(/[^\d+]/g, '');
      const matched = getCountryFromPhone(cleaned);
      if (matched && matched.dialCode !== country.dialCode) {
        onCountryChange(matched);
      }
      if (matched) {
        onChange(cleaned.slice(matched.dialCode.length));
        return;
      }
    }
    onChange(raw.replace(/[^\d\s-]/g, ''));
  };

  const e164Preview = formatInternationalPhone(value, country);

  return (
    <div className="space-y-1.5">
      {label && (
        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
          {label}
        </label>
      )}
      <div className="flex items-stretch gap-2">
        <button
          type="button"
          onClick={() => {
            setQuery('');
            setOpen(true);
          }}
          aria-label={`Select country (${country.name} ${country.dialCode})`}
          className="shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-2.5 text-sm font-semibold text-slate-900 dark:text-white hover:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-600 min-h-[46px] transition-colors"
        >
          <span className="text-base leading-none" aria-hidden="true">
            {country.flag}
          </span>
          <span className="font-mono text-xs sm:text-sm tabular-nums">{country.dialCode}</span>
          <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
        </button>

        <input
          type="tel"
          required={required}
          maxLength={24}
          value={value}
          onChange={(e) => handleNumberChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-white placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 min-h-[46px]"
        />
      </div>

      {showPreview && e164Preview.length >= 6 && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          {country.flag} {country.name} ·{' '}
          <span className="font-mono font-medium text-slate-700 dark:text-slate-200">
            {e164Preview}
          </span>
        </p>
      )}

      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[82vh] rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Globe className="h-5 w-5 text-blue-600" />
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Select Country
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {COUNTRIES.length} countries & territories worldwide
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close country picker"
                className="h-9 w-9 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
              <div className="relative">
                <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search country, code (e.g. +44, US, India)"
                  className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 pl-9 pr-3 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredCountries.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  No matching country found.
                </div>
              ) : (
                filteredCountries.map((c) => {
                  const selected = c.iso === country.iso;
                  return (
                    <button
                      key={c.iso}
                      type="button"
                      onClick={() => {
                        onCountryChange(c);
                        setOpen(false);
                      }}
                      className={`w-full px-5 py-3 flex items-center justify-between gap-3 text-left transition-colors min-h-[48px] ${
                        selected
                          ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/70 text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <span className="text-xl leading-none shrink-0" aria-hidden="true">
                          {c.flag}
                        </span>
                        <span className="text-sm font-medium truncate">{c.name}</span>
                      </span>
                      <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                        {c.dialCode}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
