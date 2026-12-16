/** One model row derived from agy's `models.list` variants. */
export interface AgyCatalogModel {
    readonly id: string;
    readonly name: string;
    readonly default: boolean;
    readonly contextWindow?: number;
    readonly efforts: readonly string[];
    readonly defaultEffort?: string;
    readonly inputModalities: readonly ('text' | 'image')[];
}
/**
 * Derive model families from a parsed agy config document.
 * Variants such as `gemini-4-hydrogen-high` collapse into one family with efforts;
 * `models.defaultModelId` selects the default family and its default effort.
 * @param value - parsed `config.json`.
 * @returns derived rows, or undefined when the document lists no usable model.
 */
export declare function agyModelsFromConfig(value: unknown): AgyCatalogModel[] | undefined;
/**
 * Read derived models from an agy config file. The cache stores only derived rows
 * keyed by modification time and size; unreadable or partial files return undefined.
 * @param file - absolute or relative path to agy's `config.json`.
 * @returns derived rows, or undefined when the file is unavailable or has no models.
 */
export declare function readAgyCatalogFile(file: string): readonly AgyCatalogModel[] | undefined;
/**
 * Forget the cached derived catalog of one file, or all files.
 * @param file - absolute path whose cache is dropped; omission drops every entry.
 */
export declare function invalidateAgyCatalog(file?: string): void;
interface AgyDiscoveryOptions {
    /** Home directory containing `.cc-switch` and the default `.gemini` profile. */
    readonly home?: string;
}
/**
 * Resolve the local agy config path without reading any credentials.
 * An explicit `modelCatalogFile` wins; otherwise CC Switch's `agyConfigDir`
 * is tried first, then the default `~/.gemini/config/config.json`.
 * @param configured - explicit `modelCatalogFile`, when configured.
 * @param options - home directory override for deterministic discovery.
 * @returns an existing config file path, or undefined when none is available.
 */
export declare function resolveAgyCatalogFile(configured: string | undefined, options?: AgyDiscoveryOptions): string | undefined;
export {};
//# sourceMappingURL=model-catalog.d.ts.map