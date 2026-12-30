/** What the Backstage core and its tools hand each other. Types only: nothing here is built. */

export type RowState = 'ready' | 'warning' | 'blocked' | 'running' | 'done' | 'failed' | 'skipped' | 'not-started' | 'unknown';

export interface RowResult {
  message?: string;
  /** Went through, but these parts did not */
  partial?: string[];
  /** What undo needs. Without it the row can't be undone. From an undo: what is left to undo later. */
  undo?: Record<string, unknown>;
  /** Nothing had to be done */
  skipped?: boolean;
}

export interface Row {
  id: number;
  /** What the user typed or loaded */
  input: string;
  /** The page's title as the wiki writes it */
  title: string;
  state: RowState;
  notes: string[];
  selected: boolean;
  /** The page's latest revision when it was checked */
  revid?: number;
  /** The rest makes no sense if this row fails */
  haltOnFail?: boolean;
  /** `diff` and `pictures` are shown at Check and not kept in the history */
  data: Record<string, any>;
  result?: RowResult;
}

export type Form = Record<string, any>;

export interface Api {
  user: string;
  dryRun: boolean;
  can(right: string): boolean;
  get(params: Record<string, unknown>): Promise<any>;
  /** Every item of a `list=` module, however many requests that takes */
  getAll(params: Record<string, unknown>, list: string, onCount?: (n: number) => void): Promise<any[]>;
  /** Waits with a countdown on the page. False when the user pressed Stop meanwhile. */
  pause(seconds: number): Promise<boolean>;
  /** The only way to change the wiki. Does nothing in a dry run. */
  write(params: Record<string, unknown>): Promise<any>;
  /**
   * Sends a file. Unlike `write`, warnings are an answer and not an error: look at
   * `upload.result` and `upload.warnings`. Does nothing in a dry run.
   */
  upload(file: Blob, params: Record<string, unknown>): Promise<any>;
}

export interface Titles {
  parseLines(text: string): string[];
  resolveTitles(inputs: string[], api: Api, action?: string): Promise<Row[]>;
  loadCategory(name: string, api: Api, onCount?: (n: number) => void): Promise<string[]>;
  loadPrefix(prefix: string, api: Api, onCount?: (n: number) => void): Promise<string[]>;
  loadLinksHere(title: string, api: Api, onCount?: (n: number) => void): Promise<string[]>;
}

export interface Tool {
  id: string;
  label: string;
  needsReason: boolean;
  /** What the tool works on, when that isn't a "page" */
  noun?: string;
  /** Whether rows with a warning start out ticked. By row: "Select all" then leaves warnings alone. */
  warningsSelected: boolean | ((row: Row) => boolean);
  /** Above this many pages the user types the number to confirm */
  typedConfirmAbove?: number;
  /** Red confirm button */
  destructive?: boolean;
  /** Milliseconds between rows; 1000 when missing */
  gap?(api: Api): number;
  /** The tool's own fields: a Vue options object with the props `form` and `api` (null at first) */
  fields: any;
  newForm(): Form;
  /** False when the tool finds its pages itself, so no list is needed */
  needsList(form: Form): boolean;
  /** Why Check can't start, or null */
  problem(form: Form, api: Api): string | null;
  /** The form holds work that is gone when the page is left or another run is opened */
  holds?(form: Form): boolean;
  /** Start over: let go of everything kept outside the form */
  clear?(): void;
  /** The settings in words, shown next to the confirm button */
  settings(form: Form): string[];
  /** The confirm button: "Edit 37 pages" */
  action(count: number, rows: Row[]): string;
  check(inputs: string[], form: Form, api: Api): Promise<Row[]>;
  run(row: Row, form: Form, api: Api): Promise<RowResult>;
  undo?(row: Row, api: Api): Promise<RowResult>;
}
