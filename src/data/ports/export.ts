export type ImportMode = 'merge' | 'replace'

export interface ImportResult {
  mode: ImportMode
  shows: number
  artists: number
  enums: number
  blobs: number
}

/** ZIP 备份保底：manifest.json + blobs/<sha256>，不依赖任何数据源 */
export interface CatalogExporter {
  exportZip(): Promise<Blob>
  importZip(file: Blob, mode: ImportMode): Promise<ImportResult>
}
