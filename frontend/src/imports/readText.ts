/** A chosen file's text: UTF-8, as Data Loader writes it, else Windows-1254, as Excel saves a
 * Turkish CSV. A byte-order mark is dropped. Read with FileReader, which every browser has. */
export function readText(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("The file couldn't be read"));
    reader.onload = () => resolve(decode(new Uint8Array(reader.result as ArrayBuffer)));
    reader.readAsArrayBuffer(file);
  });
}

export function decode(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1254").decode(bytes);
  }
}
