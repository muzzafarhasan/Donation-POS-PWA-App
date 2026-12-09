// Optional feature: write and read JSON backup files with the File System
// Access API. This works only in Chromium browsers (Chrome, Edge, Samsung
// Internet) over HTTPS. Each call asks the user to pick a file again.
//
// To remove this feature: delete this file, remove the "Direct file" card and
// its handlers in js/screens/settings.js, and remove this file from sw.js.

export function isSupported() {
  return typeof window !== 'undefined'
    && typeof window.showSaveFilePicker === 'function'
    && typeof window.showOpenFilePicker === 'function';
}

const JSON_TYPES = [{
  description: 'JSON backup file',
  accept: { 'application/json': ['.json'] },
}];

export async function saveTextToFile(text, suggestedName) {
  if (!isSupported()) throw new Error('This browser cannot save files directly.');
  const handle = await window.showSaveFilePicker({
    suggestedName: suggestedName || 'donation-pos-backup.json',
    types: JSON_TYPES,
  });
  const writable = await handle.createWritable();
  await writable.write(text);
  await writable.close();
  return (handle.name || suggestedName || 'backup.json');
}

export async function pickTextFile() {
  if (!isSupported()) throw new Error('This browser cannot open files directly.');
  const [handle] = await window.showOpenFilePicker({ multiple: false, types: JSON_TYPES });
  const file = await handle.getFile();
  return { name: file.name, text: await file.text() };
}
