export interface ImportedPhoneContact {
  name: string;
  phone: string;
}

interface NavigatorWithContacts extends Navigator {
  contacts?: {
    select: (
      properties: Array<'name' | 'tel' | 'email'>,
      options?: { multiple?: boolean },
    ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
  };
}

export function isContactPickerSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as NavigatorWithContacts;
  return Boolean(nav.contacts && typeof nav.contacts.select === 'function');
}

/**
 * Normalize a phone number into digits for reliable duplicate matching across formats.
 * Compares trailing 9 digits when numbers include/omit country codes.
 */
export function phoneMatchKey(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length >= 9) return digits.slice(-9);
  return digits;
}

/**
 * Open the native device Contact Picker API (Android Chrome / Samsung Internet / etc.)
 * and return normalized contacts selected by the user.
 */
export async function pickPhoneContactsNative(): Promise<{
  ok: boolean;
  contacts: ImportedPhoneContact[];
  error?: string;
}> {
  if (!isContactPickerSupported()) {
    return {
      ok: false,
      contacts: [],
      error:
        'Direct phonebook picker is only supported on mobile Chrome / Android WebView. Use "Import .vcf / .csv" to load all contacts on any device.',
    };
  }

  try {
    const nav = navigator as NavigatorWithContacts;
    const picked = await nav.contacts!.select(['name', 'tel'], { multiple: true });
    const results: ImportedPhoneContact[] = [];
    const seen = new Set<string>();

    for (const entry of picked) {
      const displayName = (entry.name?.[0] || '').trim();
      const phones = entry.tel || [];
      for (const rawTel of phones) {
        const cleaned = rawTel.trim();
        if (!cleaned || cleaned.replace(/\D/g, '').length < 3) continue;
        const key = phoneMatchKey(cleaned);
        if (seen.has(key)) continue;
        seen.add(key);
        results.push({
          name: (displayName || cleaned).slice(0, 80),
          phone: cleaned.slice(0, 32),
        });
      }
    }

    return { ok: true, contacts: results };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'AbortError' || name === 'InvalidStateError') {
      return { ok: false, contacts: [], error: 'Contact selection was canceled.' };
    }
    return {
      ok: false,
      contacts: [],
      error:
        'Could not open the phone contact picker here. Try "Import .vcf / .csv" or add a contact manually.',
    };
  }
}

function decodeQuotedPrintable(value: string): string {
  return value.replace(/=([0-9A-Fa-f]{2})/g, (_m, hex) =>
    String.fromCharCode(parseInt(hex, 16)),
  );
}

/**
 * Parse an exported phonebook `.vcf` (vCard 2.1 / 3.0 / 4.0) file into contacts.
 */
export function parseVCardFile(text: string): ImportedPhoneContact[] {
  const unfolded = text.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  const cards = unfolded.split(/BEGIN:VCARD/i).slice(1);
  const results: ImportedPhoneContact[] = [];
  const seen = new Set<string>();

  for (const card of cards) {
    const lines = card.split(/\r?\n/);
    let fullName = '';
    const phones: string[] = [];

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      const upper = line.toUpperCase();

      if (upper.startsWith('FN:') || upper.startsWith('FN;')) {
        const idx = line.indexOf(':');
        if (idx !== -1) {
          let val = line.slice(idx + 1).trim();
          if (/QUOTED-PRINTABLE/i.test(line.slice(0, idx))) {
            val = decodeQuotedPrintable(val);
          }
          if (val) fullName = val;
        }
      } else if (!fullName && (upper.startsWith('N:') || upper.startsWith('N;'))) {
        const idx = line.indexOf(':');
        if (idx !== -1) {
          const parts = line
            .slice(idx + 1)
            .split(';')
            .map((p) => p.trim())
            .filter(Boolean);
          if (parts.length > 0) {
            fullName = parts.length >= 2 ? `${parts[1]} ${parts[0]}`.trim() : parts[0];
          }
        }
      } else if (upper.startsWith('TEL:') || upper.startsWith('TEL;')) {
        const idx = line.indexOf(':');
        if (idx !== -1) {
          const tel = line.slice(idx + 1).replace(/^tel:/i, '').trim();
          if (tel && tel.replace(/\D/g, '').length >= 3) {
            phones.push(tel);
          }
        }
      }
    }

    for (const phone of phones) {
      const key = phoneMatchKey(phone);
      if (seen.has(key)) continue;
      seen.add(key);
      results.push({
        name: (fullName || phone).slice(0, 80),
        phone: phone.slice(0, 32),
      });
    }
  }

  return results;
}

/**
 * Parse a simple `.csv` contacts export (e.g. Google Contacts CSV) into contacts.
 */
export function parseCsvContacts(text: string): ImportedPhoneContact[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitCsvRow = (row: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitCsvRow(lines[0]).map((h) => h.toLowerCase());
  const nameIdx = headers.findIndex(
    (h) => h === 'name' || h === 'full name' || h === 'first name' || h === 'given name',
  );
  const lastNameIdx = headers.findIndex(
    (h) => h === 'last name' || h === 'family name',
  );
  const phoneIdx = headers.findIndex(
    (h) => h.includes('phone') && (h.includes('value') || h.includes('number') || h === 'phone'),
  );
  const fallbackPhoneIdx = phoneIdx !== -1 ? phoneIdx : headers.findIndex((h) => h.includes('tel') || h.includes('mobile') || h.includes('phone'));

  if (fallbackPhoneIdx === -1) return [];

  const results: ImportedPhoneContact[] = [];
  const seen = new Set<string>();

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvRow(lines[i]);
    const rawPhone = (cols[fallbackPhoneIdx] || '').split(':::')[0].trim();
    if (!rawPhone || rawPhone.replace(/\D/g, '').length < 3) continue;
    const key = phoneMatchKey(rawPhone);
    if (seen.has(key)) continue;
    seen.add(key);

    const first = nameIdx !== -1 ? (cols[nameIdx] || '').trim() : '';
    const last = lastNameIdx !== -1 ? (cols[lastNameIdx] || '').trim() : '';
    const combinedName = `${first} ${last}`.trim() || rawPhone;

    results.push({
      name: combinedName.slice(0, 80),
      phone: rawPhone.slice(0, 32),
    });
  }

  return results;
}

export async function parseContactsImportFile(file: File): Promise<ImportedPhoneContact[]> {
  const text = await file.text();
  if (file.name.toLowerCase().endsWith('.vcf') || /BEGIN:VCARD/i.test(text)) {
    return parseVCardFile(text);
  }
  return parseCsvContacts(text);
}
