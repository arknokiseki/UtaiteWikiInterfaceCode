/**
 * The page every tool shares: Choose, Check, Run, Results. It gets Vue, Codex and
 * everything that touches the wiki or the browser from outside, so tests can run it.
 *
 * Text from the wiki or the user is only ever shown through {{ }}.
 */
import type { Api, Row, RowState, Tool, Titles } from './types.js';
import type { History, SavedRun } from './history.js';
import { runQueue } from './queue.js';
import type { Run } from './queue.js';

export interface PageOptions {
  /** Vue makes this reactive: tools may arrive after the page is drawn */
  tools: Tool[];
  start: string;
  titles: Titles;
  makeApi(dryRun: boolean): Promise<Api>;
  history: History;
  locks?: { request(name: string, options: object, work: (lock: unknown) => Promise<void>): Promise<void> };
  /** The address of a page, or of a tool's own page */
  pageUrl(title: string): string;
  copy(text: string): Promise<void>;
  sleep(ms: number): Promise<void>;
  /** The tool of this address is on its way; settles when it should have arrived */
  coming?: Promise<unknown>;
}

const SHOW = 200;
const STATES: Record<RowState, string> = {
  ready: 'Ready', warning: 'Warning', blocked: 'Blocked', running: 'Running', done: 'Done', failed: 'Failed',
  skipped: 'Skipped', 'not-started': 'Not started', unknown: 'Unknown',
};
const ORDER: RowState[] = ['done', 'failed', 'unknown', 'ready', 'warning', 'blocked', 'running', 'skipped', 'not-started'];
const COMPONENTS = ['CdxButton', 'CdxCheckbox', 'CdxField', 'CdxMessage', 'CdxProgressBar', 'CdxSelect', 'CdxTextArea', 'CdxTextInput', 'CdxToggleSwitch'];

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

function count(rows: Row[]): string {
  return ORDER.map((state) => [state, rows.filter((row) => row.state === state).length] as [RowState, number])
    .filter(([, n]) => n > 0)
    .map(([state, n]) => `${n} ${state === 'warning' ? 'with a warning' : STATES[state].toLowerCase()}`).join(', ');
}

const Rows = {
  props: { rows: { type: Array, required: true }, noun: { type: String, default: 'page' }, pick: Boolean, careful: Boolean, pageUrl: { type: Function, required: true } },
  data: () => ({ show: 'all', limit: SHOW, states: STATES }),
  computed: {
    filters(this: any) {
      const present = ORDER.filter((state) => this.rows.some((row: Row) => row.state === state));
      return [{ value: 'all', label: `All (${this.rows.length})` }].concat(present.map((state) => ({
        value: state, label: `${STATES[state]} (${this.rows.filter((row: Row) => row.state === state).length})`,
      })));
    },
    // The chosen state can empty out while a run goes on
    current(this: any): string { return this.filters.some((f: any) => f.value === this.show) ? this.show : 'all'; },
    matching(this: any): Row[] { return this.current === 'all' ? this.rows : this.rows.filter((row: Row) => row.state === this.current); },
    // Where warnings need a tick by hand, they are only ticked together when nothing else is shown
    pickable(this: any): Row[] {
      const warnings = !this.careful || this.current === 'warning';
      // Only what is drawn: "all shown" must be true
      return this.matching.slice(0, this.limit).filter((row: Row) => row.state === 'ready' || (warnings && row.state === 'warning'));
    },
    /** Rows with a warning, when they have to be looked at before they can be ticked together */
    warned(this: any): number { return this.pick && this.careful && this.current !== 'warning' ? this.rows.filter((row: Row) => row.state === 'warning').length : 0; },
    heads(this: any): string { return this.noun[0].toUpperCase() + this.noun.slice(1); },
    allPicked(this: any): boolean { return this.pickable.length > 0 && this.pickable.every((row: Row) => row.selected); },
  },
  methods: {
    canPick: (row: Row): boolean => row.state === 'ready' || row.state === 'warning',
    pickAll(this: any, on: boolean) { this.pickable.forEach((row: Row) => { row.selected = on; }); },
    notes: (row: Row): string[] => row.notes.concat((row.result && row.result.message) || [], (row.result && row.result.partial) || []),
    mark: (kind: string): string => (kind === 'removed' ? '−' : kind === 'added' ? '+' : ' '),
    said: (kind: string): string => (kind === 'removed' ? 'Removed: ' : kind === 'added' ? 'Added: ' : ''),
  },
  template: `
    <div class="bs-filter">
      <cdx-checkbox v-if="pick && pickable.length" inline :model-value="allPicked" @update:model-value="pickAll">{{ careful && current !== 'warning' ? 'Select all without a warning' : 'Select all shown' }}</cdx-checkbox>
      <cdx-select v-if="filters.length > 2" :selected="current" @update:selected="show = $event" :menu-items="filters" aria-label="Show rows"></cdx-select>
      <cdx-button v-if="warned" type="button" @click="show = 'warning'">Show the {{ warned }} with a warning</cdx-button>
    </div>
    <div class="bs-table" tabindex="0" role="region" :aria-label="heads + 's'">
      <table>
        <thead><tr>
          <th v-if="pick" scope="col" class="bs-pick"><span class="bs-hidden">Selected</span></th>
          <th scope="col">{{ heads }}</th><th scope="col">State</th><th scope="col">Details</th>
        </tr></thead>
        <tbody>
          <tr v-for="row in matching.slice(0, limit)" :key="row.id">
            <td v-if="pick" class="bs-pick">
              <cdx-checkbox v-if="canPick(row)" v-model="row.selected" hide-label>{{ row.title }}</cdx-checkbox>
            </td>
            <td class="bs-title"><a v-if="row.state !== 'blocked' || row.revid" :href="pageUrl(row.title)" target="_blank">{{ row.title }}</a>
              <template v-else>{{ row.title }}</template></td>
            <td class="bs-status"><span :class="'bs-chip bs-chip--' + row.state">{{ states[row.state] }}</span></td>
            <td class="bs-details">
              <div v-for="(note, i) in notes(row)" :key="i">{{ note }}</div>
              <div v-if="pick && row.data.pictures" class="bs-pictures">
                <figure v-for="(picture, i) in row.data.pictures" :key="i"><img :src="picture.src" alt="" loading="lazy"><figcaption>{{ picture.label }}</figcaption></figure>
              </div>
              <div v-if="pick && row.data.diff" class="bs-diff">
                <div v-for="(line, i) in row.data.diff" :key="i" :class="'bs-line bs-line--' + line.kind"
                  ><span aria-hidden="true">{{ mark(line.kind) }} </span><span class="bs-hidden">{{ said(line.kind) }}</span>{{ line.text }}</div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <cdx-button v-if="matching.length > limit" @click="limit += 200">Show more ({{ matching.length - limit }} left)</cdx-button>`,
};

/** The root component. `mountPage` gives it its parts. */
export function createPage(o: PageOptions): any {
  let run: Run | null = null;
  const leave = (e: BeforeUnloadEvent): void => { e.preventDefault(); e.returnValue = ''; };
  // Two, so that the end of a run doesn't take away the one for unsent work
  const leaveWork = (e: BeforeUnloadEvent): void => leave(e);

  return {
    components: { BsRows: Rows },
    data: () => ({
      tools: o.tools,
      wanted: o.start,
      waiting: !!o.coming,
      step: 'choose' as 'choose' | 'check' | 'run' | 'results',
      api: null as Api | null,
      form: null as any,
      /** The settings that were checked: the run uses these, whatever the fields say by then */
      checked: null as any,
      starting: false,
      list: '',
      source: 'category',
      sourceText: '',
      sources: [
        { value: 'category', label: 'Pages in a category' },
        { value: 'prefix', label: 'Pages that start with' },
        { value: 'links', label: 'Pages that link to' },
      ],
      busy: '',
      error: '',
      rows: [] as Row[],
      job: [] as Row[],
      dry: false,
      reason: '',
      typed: '',
      undoing: false,
      ran: null as SavedRun | null,
      stopping: false,
      asked: '',
      ended: '',
      wait: 0,
      spoken: '',
      since: 0,
      minutes: 0,
      unsaved: false,
      copied: false,
      broken: false,
      past: [] as SavedRun[],
    }),

    created(this: any) { if (o.coming) o.coming.then(() => { this.waiting = false; }); },

    computed: {
      noun(this: any): string { return (this.tool && this.tool.noun) || 'page'; },
      careful(this: any): boolean { return this.tool.warningsSelected !== true; },
      // They arrive in any order
      sorted(this: any): Tool[] { return this.tools.slice().sort((a: Tool, b: Tool) => (a.label < b.label ? -1 : 1)); },
      tool(this: any): Tool | null { return this.tools.filter((t: Tool) => t.id === o.start)[0] || null; },
      picked(this: any): Row[] { return this.rows.filter((r: Row) => r.selected && (r.state === 'ready' || r.state === 'warning')); },
      pickedIds(this: any): string { return this.picked.map((r: Row) => r.id).join(); },
      settings(this: any): string[] { return this.checked ? this.tool.settings(this.checked) : []; },
      partly(this: any): number { return this.job.filter((r: Row) => r.result && r.result.partial && r.result.partial.length).length; },
      mustType(this: any): boolean {
        return !this.dry && this.tool.typedConfirmAbove !== undefined && this.picked.length > this.tool.typedConfirmAbove;
      },
      confirmProblem(this: any): string {
        if (!this.picked.length) return `No ${this.noun} is selected`;
        if (this.tool.needsReason && !this.form.note.trim()) return 'Give a reason first';
        if (this.mustType && this.typed.trim() !== String(this.picked.length)) return `Type ${this.picked.length} to confirm`;
        return '';
      },
      /** Leaving now would lose work: chosen files that are not on the wiki yet */
      holding(this: any): boolean {
        if (!this.tool || !this.form || !this.tool.holds || !this.tool.holds(this.form)) return false;
        return this.step !== 'results' || this.left.length > 0 || !!(this.ran && this.ran.dryRun);
      },
      over(this: any): number { return this.job.filter((r: Row) => ['done', 'failed', 'skipped', 'unknown'].indexOf(r.state) !== -1).length; },
      current(this: any): Row | undefined { return this.job.filter((r: Row) => r.state === 'running')[0]; },
      left(this: any): Row[] { return this.job.filter((r: Row) => ['failed', 'unknown', 'not-started'].indexOf(r.state) !== -1); },
      undoable(this: any): Row[] {
        if (!this.tool.undo || this.undoing || (this.ran && this.ran.dryRun)) return [];
        return this.job.filter((r: Row) => r.state === 'done' && r.result && r.result.undo);
      },
      heading(this: any): string {
        const dry = this.ran && this.ran.dryRun && (this.step === 'run' || this.step === 'results') ? 'Dry run: ' : '';
        const undo = this.undoing ? 'undo: ' : '';
        const name = { choose: `choose ${this.noun}s`, check: 'check', run: 'running', results: 'results' }[this.step as 'run'];
        const words = dry + undo + name;
        return words[0].toUpperCase() + words.slice(1);
      },
      recent(this: any): SavedRun[] { return this.past.filter((r: SavedRun) => r.tool === this.tool.id); },
    },

    watch: {
      holding(this: any, on: boolean) { window[on ? 'addEventListener' : 'removeEventListener']('beforeunload', leaveWork as EventListener); },
      // The number confirms these pages, not any other ones
      pickedIds(this: any) { this.typed = ''; },
      tool: { immediate: true, handler(this: any, tool: Tool | null) { if (tool && !this.form) this.begin(); } },
      step(this: any) { this.$nextTick(() => { if (this.$refs.heading) this.$refs.heading.focus(); }); },
      over(this: any, now: number) {
        // From how long the rows took so far, waiting included
        this.minutes = now ? Math.round(((Date.now() - this.since) / now) * (this.job.length - now) / 60000) : 0;
        // Every tenth of the way, not every row
        const total = this.job.length;
        const before = Math.floor(((now - 1) * 10) / total);
        if (total && now > 0 && Math.floor((now * 10) / total) !== before) this.spoken = `${now} of ${total}`;
      },
    },

    errorCaptured(this: any, e: Error) {
      this.error = e.message;
      // Never hide the page, and with it Stop, while something is running
      if (this.step === 'choose') this.broken = true;
      return true;
    },

    methods: {
      count,
      plural,
      pageUrl: o.pageUrl,
      when: (iso: string): string => new Date(iso).toLocaleString(),

      begin(this: any) {
        this.form = Object.assign({ note: '' }, this.tool.newForm());
        this.past = o.history.all();
        o.makeApi(false).then((api) => { this.api = api; }, (e) => { this.error = e.message; });
      },

      async load(this: any) {
        const what = this.sourceText.trim();
        if (!what || !this.api || this.busy) return;
        const load = { category: o.titles.loadCategory, prefix: o.titles.loadPrefix, links: o.titles.loadLinksHere }[this.source as 'links'];
        this.error = '';
        this.busy = 'Loading…';
        try {
          const found = await load(what, this.api, (n) => { this.busy = `Loading… ${plural(n, 'page')} so far`; });
          if (!found.length) this.error = `Nothing found for “${what}”`;
          else {
            this.list = this.list.replace(/\s*$/, '') + (this.list.trim() ? '\n' : '') + found.join('\n') + '\n';
            this.spoken = `Added ${plural(found.length, 'page')}`;
            this.sourceText = '';
          }
        } catch (e) {
          this.error = (e as Error).message;
        }
        this.busy = '';
      },

      async check(this: any) {
        if (!this.api || this.busy || this.starting || run) return;
        const inputs = this.tool.needsList(this.form) ? o.titles.parseLines(this.list) : [];
        this.error = this.tool.problem(this.form, this.api)
          || (this.tool.needsList(this.form) && !inputs.length ? 'Add at least one page' : '');
        if (this.error) return;
        this.busy = 'Checking…';
        const form = JSON.parse(JSON.stringify(this.form));
        try {
          const rows: Row[] = await this.tool.check(inputs, form, this.api);
          // Never draw over a run: Stop would be gone
          if (this.starting || run) { this.busy = ''; return; }
          this.checked = form;
          rows.forEach((row) => { if (row.state === 'warning') row.selected = typeof this.tool.warningsSelected === 'function' ? this.tool.warningsSelected(row) : this.tool.warningsSelected; });
          this.rows = rows;
          this.typed = '';
          this.spoken = '';
          this.undoing = false;
          this.step = 'check';
        } catch (e) {
          this.error = (e as Error).message;
        }
        this.busy = '';
      },

      confirm(this: any) {
        if (this.confirmProblem) { this.error = this.confirmProblem; return undefined; }
        // The note is written after the check
        const form = Object.assign({}, this.checked, { note: this.form.note });
        // Copies, so that a dry run leaves the checked list as it was
        return this.start(this.picked.map((row: Row) => Object.assign({}, row, { notes: [] })), this.dry, form,
          (row: Row, api: Api) => this.tool.run(row, form, api));
      },

      async undo(this: any) {
        // Backwards: what came last is undone first
        const rows = this.undoable.slice().reverse().map((row: Row) => Object.assign({}, row, { state: 'ready', selected: true, notes: [], haltOnFail: false }));
        const before = new Map<number, Row>(rows.map((row: Row) => [row.id, Object.assign({}, row)]));
        const undoneRun = this.ran.id;
        this.undoing = true;
        const began = await this.start(rows, false, this.ran.form, (row: Row, api: Api) => this.tool.undo(before.get(row.id), api));
        // Nothing was undone, so nothing may say so
        if (!began) { this.undoing = false; return; }
        // So that the history doesn't offer to undo the same pages again
        const saved = o.history.all().filter((r) => r.id === undoneRun)[0];
        if (!saved) return;
        this.job.filter((row: Row) => row.state === 'done').forEach((row: Row) => {
          const kept = saved.rows.filter((r) => r.id === row.id)[0];
          const rest = row.result && row.result.undo;
          // Something is left to undo: keep what that needs
          if (kept) kept.result = rest ? { message: 'Undone only partly', partial: row.result!.partial, undo: rest } : { message: 'Undone' };
        });
        o.history.save(saved);
        this.past = o.history.all();
      },

      async start(this: any, rows: Row[], dryRun: boolean, form: any, work: (row: Row, api: Api) => Promise<any>): Promise<boolean> {
        if (this.starting || run) return false;
        this.starting = true;
        this.error = '';
        let had = false;
        let began = false;
        const go = async (): Promise<void> => {
          had = true;
          // Rights and login may have changed since the page was opened
          const api = await o.makeApi(dryRun);
          began = true;
          // For the extra steps inside a row; between rows the queue does the waiting
          api.pause = async (seconds) => {
            for (let left = seconds; left > 0 && !this.stopping; left--) {
              // Short pauses are only good manners, nothing to tell
              if (seconds > 5) this.wait = left;
              await o.sleep(1000);
            }
            this.wait = 0;
            return !this.stopping;
          };
          this.job = rows;
          Object.assign(this, { stopping: false, asked: '', ended: '', wait: 0, spoken: '', copied: false, unsaved: false, since: Date.now(), minutes: 0 });
          this.ran = { id: new Date().toISOString(), tool: this.tool.id, started: new Date().toISOString(), dryRun, rows: [],
            form: JSON.parse(JSON.stringify(form || {})) };
          this.step = 'run';
          window.addEventListener('beforeunload', leave);
          try {
            run = runQueue({
              rows: this.job,
              run: (row) => work(row, api),
              gap: () => (dryRun ? 0 : this.tool.gap ? this.tool.gap(api) : 1000),
              // Undo and dry runs are not worth remembering
              before: () => { if (!dryRun && !this.undoing) this.unsaved = !o.history.save(Object.assign({}, this.ran, { rows: this.job })); },
              changed: () => undefined,
              waiting: (seconds) => { this.wait = seconds; },
              asking: (message) => { this.asked = message; },
              halted: (message) => { this.ended = message; },
              sleep: o.sleep,
            });
            const end = await run.end;
            if (end === 'stopped') this.ended = 'You stopped it.';
          } finally {
            run = null;
            window.removeEventListener('beforeunload', leave);
          }
          if (this.undoing) o.history.remove(this.ran.id);
          this.past = o.history.all();
          this.step = 'results';
          this.spoken = `Finished: ${count(this.job)}`;
        };
        try {
          if (o.locks) await o.locks.request('backstage-run', { ifAvailable: true }, (lock) => (lock ? go() : Promise.resolve()));
          else await go();
          if (!had) this.error = 'Another tab is running a job. Wait for it to finish.';
        } catch (e) {
          this.error = (e as Error).message;
        }
        this.starting = false;
        return began;
      },

      stop(this: any) { this.stopping = true; this.asked = ''; if (run) run.stop(); },
      carryOn(this: any) { this.asked = ''; if (run) run.resume(); },

      async again(this: any) {
        if (this.starting || run) return;
        const left: string[] = this.left.map((row: Row) => row.title);
        this.list = left.join('\n') + '\n';
        this.step = 'choose';
        await this.check();
        // A rename finds its pages itself, among them those that were left out on purpose
        if (this.step === 'check') this.rows.forEach((row: Row) => { if (left.indexOf(row.title) === -1) row.selected = false; });
      },

      open(this: any, saved: SavedRun) {
        if (this.starting || run) return;
        this.form = Object.assign({ note: '' }, this.tool.newForm(), saved.form);
        this.ran = saved;
        this.job = saved.rows;
        this.undoing = false;
        this.ended = '';
        this.copied = false;
        this.step = 'results';
      },

      fresh(this: any) {
        if (this.starting || run) return;
        if (this.tool.clear) this.tool.clear();
        this.list = ''; this.rows = []; this.job = []; this.undoing = false; this.form = null; this.begin(); this.step = 'choose';
      },

      async report(this: any) {
        const lines = this.job.map((row: Row) => [STATES[row.state], row.title]
          .concat((row.result && row.result.message) || [], (row.result && row.result.partial) || []).join('\t'));
        if (this.ran && this.ran.dryRun) lines.unshift('Dry run: nothing was changed');
        await o.copy(lines.join('\n'));
        this.copied = true;
      },
    },

    template: `
      <div class="backstage">
        <div v-if="!tool && waiting" class="bs-state" role="status"><div class="bs-meter" aria-hidden="true"><i v-for="n in 5" :key="n"></i></div><p>Setting the stage…</p></div>
        <nav v-else-if="tools.length > 1 || !tool" aria-label="Backstage tools" class="bs-tools">
          <p v-if="!tool">{{ wanted ? 'You can’t use this tool, or there is none at this address. ' : '' }}Choose a tool:</p>
          <a v-for="t in sorted" :key="t.id" :href="pageUrl('Special:Backstage/' + t.id)" :aria-current="t === tool ? 'page' : undefined">{{ t.label }}</a>
        </nav>
        <cdx-message v-if="broken" type="error">This tool ran into a problem and was closed: {{ error }}</cdx-message>
        <template v-else-if="tool && form">
          <h2 ref="heading" tabindex="-1">{{ tool.label }}: {{ heading }}</h2>
          <p class="bs-hidden" role="status">{{ spoken }}</p>
          <cdx-message v-if="error" type="error" role="alert">{{ error }}</cdx-message>

          <form v-if="step === 'choose'" class="bs-form" @submit.prevent="check">
            <fieldset class="bs-form bs-plain" :disabled="!!busy">
            <component :is="tool.fields" :form="form" :api="api"></component>
            <template v-if="tool.needsList(form)">
              <cdx-field>
                <template #label>Pages, one per line</template>
                <template #description>For example: Ado. Links pasted from wikitext, like * [[Ado]], work too.</template>
                <cdx-text-area v-model="list" rows="10" @keydown.ctrl.enter.prevent="check" @keydown.meta.enter.prevent="check"></cdx-text-area>
              </cdx-field>
              <fieldset class="bs-load">
                <legend>Add many pages at once</legend>
                <cdx-select v-model:selected="source" :menu-items="sources" aria-label="Where from"></cdx-select>
                <cdx-text-input v-model="sourceText" aria-label="Category, start of the title, or page" @keydown.enter.prevent="load"></cdx-text-input>
                <cdx-button type="button" :disabled="!!busy || !sourceText.trim()" @click="load">Add to the list</cdx-button>
              </fieldset>
            </template>
            </fieldset>
            <div class="bs-actions">
              <cdx-button type="submit" action="progressive" weight="primary" :disabled="!!busy || !api">Check</cdx-button>
              <span v-if="busy" role="status"><span class="bs-meter bs-meter--small" aria-hidden="true"><i v-for="n in 5" :key="n"></i></span>{{ busy }}</span>
              <span v-else class="bs-quiet">Nothing changes on the wiki yet.</span>
            </div>
            <details v-if="recent.length && !busy && !holding" class="bs-recent">
              <summary>Recent runs</summary>
              <ul><li v-for="r in recent" :key="r.id">
                <cdx-button type="button" weight="quiet" @click="open(r)">{{ when(r.started) }}: {{ count(r.rows) }}</cdx-button>
              </li></ul>
            </details>
          </form>

          <template v-else-if="step === 'check'">
            <p><strong>{{ plural(picked.length, noun) }} selected.</strong> {{ count(rows) }}.</p>
            <bs-rows :rows="rows" :noun="noun" :page-url="pageUrl" pick :careful="careful"></bs-rows>
            <form class="bs-form" @submit.prevent="confirm">
              <fieldset class="bs-form bs-plain" :disabled="starting">
              <ul v-if="settings.length" class="bs-settings"><li v-for="s in settings" :key="s">{{ s }}</li></ul>
              <cdx-field :optional="!tool.needsReason" :optional-flag="tool.needsReason ? '' : '(optional)'">
                <template #label>{{ tool.needsReason ? 'Reason' : 'Note for the summary' }}</template>
                <cdx-text-input v-model="form.note" maxlength="300" @keydown.enter.prevent></cdx-text-input>
              </cdx-field>
              <cdx-toggle-switch v-model="dry">Dry run: go through it without changing anything</cdx-toggle-switch>
              <cdx-field v-if="mustType">
                <template #label>Type {{ picked.length }} to confirm</template>
                <cdx-text-input v-model="typed" inputmode="numeric" autocomplete="off"></cdx-text-input>
              </cdx-field>
              <div class="bs-actions">
                <cdx-button type="submit" :action="tool.destructive && !dry ? 'destructive' : 'progressive'" weight="primary" :disabled="!!confirmProblem || starting"
                  >{{ dry ? 'Dry run: ' : '' }}{{ tool.action(picked.length, picked) }}</cdx-button>
                <cdx-button type="button" @click="error = ''; step = 'choose'">Back to the list</cdx-button>
                <span v-if="confirmProblem" class="bs-quiet">{{ confirmProblem }}</span>
              </div>
              </fieldset>
            </form>
          </template>

          <template v-else-if="step === 'run'">
            <cdx-progress-bar :value="over" :max="job.length" aria-label="Progress"></cdx-progress-bar>
            <p>{{ over }} of {{ job.length }}<template v-if="current">: {{ current.title }}</template><template v-if="minutes">. About {{ plural(minutes, 'minute') }} left</template></p>
            <cdx-message v-if="wait" type="warning">The wiki asked to slow down. Trying again in {{ wait }} seconds.</cdx-message>
            <cdx-message v-if="unsaved" type="warning">This browser can’t store the history. Keep this tab open until the end.</cdx-message>
            <cdx-message v-if="asked" type="warning" role="alert">The same error came three times in a row: {{ asked }}
              <div class="bs-actions"><cdx-button @click="carryOn">Carry on</cdx-button></div></cdx-message>
            <div class="bs-actions">
              <cdx-button action="destructive" :disabled="stopping" @click="stop">{{ stopping ? 'Stopping after this ' + noun + '…' : 'Stop' }}</cdx-button>
              <span class="bs-quiet">Keep this tab open.</span>
            </div>
            <bs-rows :rows="job" :noun="noun" :page-url="pageUrl"></bs-rows>
          </template>

          <template v-else>
            <cdx-message v-if="ran && ran.dryRun" type="notice">Dry run: nothing was changed.</cdx-message>
            <cdx-message :type="left.length || partly ? 'warning' : 'success'">{{ ended ? ended + ' ' : '' }}{{ count(job) }}.{{ partly ? ' ' + partly + ' of them only partly: see the details.' : '' }}</cdx-message>
            <fieldset class="bs-actions bs-plain" :disabled="starting">
              <cdx-button v-if="ran && ran.dryRun" action="progressive" weight="primary" @click="dry = false; step = 'check'">Back to do it for real</cdx-button>
              <cdx-button v-if="left.length && !undoing" @click="again">Check {{ plural(left.length, 'unfinished ' + noun) }} again</cdx-button>
              <cdx-button v-if="undoable.length" action="destructive" @click="undo">Undo {{ plural(undoable.length, noun) }}</cdx-button>
              <cdx-button @click="report">{{ copied ? 'Copied' : 'Copy report' }}</cdx-button>
              <cdx-button @click="fresh">Start over</cdx-button>
            </fieldset>
            <bs-rows :rows="job" :noun="noun" :page-url="pageUrl"></bs-rows>
          </template>
        </template>
      </div>`,
  };
}

export function mountPage(Vue: any, Codex: any, root: Element, o: PageOptions): any {
  const app = (Vue.createMwApp || Vue.createApp)(createPage(o));
  COMPONENTS.forEach((name) => app.component(name, Codex[name]));
  return app.mount(root);
}
