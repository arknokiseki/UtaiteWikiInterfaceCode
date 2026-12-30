/** The Choose step: files become cards, and every card has its own name, source and license. */
import type { Api } from '../BackstageCore/types.js';
import { known, MOST } from './known.js';
import type { Known } from './known.js';
import { fileName, nameOf, renamed } from './names.js';
import { dropped, visible } from './prepare.js';
import type { Card, Prepare, Store } from './types.js';

const SHOW = 50;
let count = 0;

const lost = (store: Store, card: Card): boolean => !store[card.key] && !card.preparing && !card.problem;

/** Text dragged into a field is none of our business */
const hasFiles = (e: DragEvent): boolean => !!e.dataTransfer && Array.from(e.dataTransfer.types).indexOf('Files') !== -1;

/** One card. A component of its own, so that typing in one of fifty doesn't draw them all again. */
const createCard = (store: Store): any => ({
  props: {
    card: { type: Object, required: true }, licenses: { type: Array, required: true }, source: { type: String, default: '' }, description: { type: String, default: '' },
  },
  emits: ['remove'],
  methods: {
    lost: (card: Card): boolean => lost(store, card),
    picture: (card: Card): string => (store[card.key] ? store[card.key].picture : ''),
  },
  template: `
    <li class="bs-card">
      <div class="bs-card__picture"><img v-if="!card.preparing && picture(card)" :src="picture(card)" alt=""><span v-else aria-hidden="true">{{ card.ext || '?' }}</span></div>
      <div class="bs-card__fields">
        <div class="bs-card__name">
          <cdx-text-input v-model="card.name" :aria-label="'Name of ' + card.from" @keydown.enter.prevent></cdx-text-input>
          <span>{{ card.ext ? '.' + card.ext : '' }}</span>
        </div>
        <cdx-text-input v-model="card.source" :placeholder="source ? 'As for all files: ' + source : 'Source'" :aria-label="'Source of ' + card.from" @keydown.enter.prevent></cdx-text-input>
        <cdx-select v-if="licenses.length > 1" v-model:selected="card.license" :menu-items="licenses" :aria-label="'License of ' + card.from"></cdx-select>
        <cdx-text-input v-model="card.description" :placeholder="description ? 'As for all files: ' + description : 'Description (optional)'" :aria-label="'Description of ' + card.from" @keydown.enter.prevent></cdx-text-input>
        <div class="bs-card__foot">
          <span v-if="card.preparing" class="bs-quiet">Preparing…</span>
          <span v-else-if="card.problem" class="bs-bad">{{ card.problem }}</span>
          <span v-else-if="lost(card)" class="bs-bad">The browser no longer has {{ card.from }}. Choose it again, and it comes back to this place.</span>
          <span v-else class="bs-quiet">{{ card.note }}</span>
          <cdx-button type="button" weight="quiet" action="destructive" :aria-label="'Remove ' + card.from" @click="$emit('remove')">Remove</cdx-button>
        </div>
      </div>
    </li>`,
});

export const createFields = (store: Store, prepare: Prepare): any => ({
  components: { BsUploadCard: createCard(store) },
  props: { form: { type: Object, required: true }, api: { type: Object, default: null } },
  data: () => ({
    about: null as Known | null, over: 0, limit: SHOW, spoken: '', problem: '',
    find: '', put: '', regex: false, renameProblem: '',
  }),
  computed: {
    limited(this: any): boolean { return !!this.api && !this.api.can('delete'); },
    shown(this: any): Card[] { return this.form.files.slice(0, this.limit); },
    preparing(this: any): number { return this.form.files.filter((card: Card) => card.preparing).length; },
    accept(this: any): string { return this.about ? this.about.types.map((type: string) => '.' + type).concat('.jpg', '.jpeg').join(',') : ''; },
    licenses(this: any): any[] { return this.about ? this.about.licenses : []; },
    choices(this: any): any[] { return [{ value: '', label: 'None chosen' }].concat(this.licenses); },
    cardChoices(this: any): any[] { return [{ value: '', label: 'As for all files' }].concat(this.licenses); },
    changes(this: any): number {
      if (!this.find && !this.put) return 0;
      try {
        return this.form.files.filter((card: Card) => renamed(card.name, this.find, this.put, this.regex) !== card.name).length;
      } catch (_e) { return 0; }
    },
  },
  watch: {
    api: { immediate: true, handler(this: any, api: Api | null) {
      if (api) known(api).then((about) => { this.about = about; }, (e) => { this.problem = (e as Error).message; });
    } },
  },
  methods: {
    add(this: any, files: File[]) {
      this.problem = '';
      const cards: Card[] = this.form.files;
      const added: { card: Card; file: File }[] = [];
      let left = 0;
      files.forEach((file) => {
        // A run from the history: the text is still there, only the file is missing
        const back = cards.filter((card) => lost(store, card) && card.from === file.name && card.fromSize === file.size
          && !added.some((a) => a.card === card))[0];
        if (back) { back.preparing = true; added.push({ card: back, file }); return; }
        if (this.limited && cards.length >= MOST) { left++; return; }
        const { name, ext } = nameOf(file.name);
        cards.push({
          key: `${Date.now().toString(36)}-${++count}`, name, ext, source: '', license: '', description: '', from: file.name, fromSize: file.size,
          size: file.size, note: '', sha1: '', problem: '', preparing: true,
        });
        // The reactive one, so that the page notices what happens to it
        added.push({ card: cards[cards.length - 1], file });
      });
      if (left) this.problem = `At most ${MOST} files at a time. ${left} ${left === 1 ? 'was' : 'were'} left out`;
      if (added.length) this.spoken = `Added ${added.length} ${added.length === 1 ? 'file' : 'files'}`;
      // One after the other: big pictures side by side could fill the memory
      this.line = added.reduce((line: Promise<void>, { card, file }) => line.then(() => this.ready(card, file)), this.line || Promise.resolve());
      return this.line;
    },
    async ready(this: any, card: Card, file: File) {
      // Removed while it was waiting
      if (this.form.files.indexOf(card) === -1) return;
      try {
        const made = await prepare(file);
        // Removed meanwhile
        if (this.form.files.indexOf(card) === -1) { if (made.picture) URL.revokeObjectURL(made.picture); return; }
        store[card.key] = { blob: made.blob, picture: made.picture };
        Object.assign(card, { ext: made.ext, sha1: made.sha1, note: made.note, size: made.blob.size, problem: '' });
      } catch (e) {
        card.problem = (e as Error).message;
      }
      card.preparing = false;
    },
    pick(this: any, e: Event) {
      const input = e.target as HTMLInputElement;
      const files = visible(Array.from(input.files || []));
      // So that picking the same file again is noticed
      input.value = '';
      return this.add(files);
    },
    hover(this: any, e: DragEvent, step: number) {
      if (!hasFiles(e)) return;
      if (step >= 0) e.preventDefault();
      this.over += step;
    },
    async drop(this: any, e: DragEvent) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      this.over = 0;
      // A switched off form stops clicks, but not drops
      if (!e.dataTransfer || this.form.reading || this.$el.closest('fieldset:disabled')) return;
      this.form.reading = true;
      try {
        const files = await dropped(e.dataTransfer);
        this.add(files);
        if (!files.length) this.problem = 'There was no file in that';
      } catch (_e) {
        this.problem = 'What you dropped can’t be read';
      }
      this.form.reading = false;
    },
    remove(this: any, card: Card) {
      const at = this.form.files.indexOf(card);
      this.form.files.splice(at, 1);
      if (store[card.key]) {
        if (store[card.key].picture) URL.revokeObjectURL(store[card.key].picture);
        delete store[card.key];
      }
      this.problem = '';
      this.spoken = `Removed ${fileName(card)}`;
      // The button that had the focus is gone
      this.$nextTick(() => {
        const next = this.$el.parentNode && this.$refs.cards && this.$refs.cards.children[Math.min(at, this.shown.length - 1)];
        const to = next ? next.querySelector('input') : this.$refs.files;
        if (to) to.focus();
      });
    },
    rename(this: any) {
      this.renameProblem = '';
      try {
        const names = this.form.files.map((card: Card) => renamed(card.name, this.find, this.put, this.regex));
        const n = this.changes;
        this.form.files.forEach((card: Card, i: number) => { card.name = names[i]; });
        this.spoken = `Renamed ${n} ${n === 1 ? 'file' : 'files'}`;
        this.find = '';
        this.put = '';
      } catch (_e) {
        this.renameProblem = 'This is not a valid regular expression';
      }
    },
  },
  template: `
    <div class="bs-upload" @dragenter="hover($event, 1)" @dragleave="hover($event, -1)" @dragover="hover($event, 0)" @drop="drop">
      <p class="bs-hidden" role="status">{{ spoken }}</p>
      <div :class="['bs-drop', { 'bs-drop--over': over > 0 }]">
        <p><strong>{{ form.reading ? 'Reading…' : 'Drop files or folders here' }}</strong></p>
        <div class="bs-actions">
          <label class="bs-file">Choose files<input ref="files" type="file" multiple :accept="accept" @change="pick"></label>
          <label class="bs-file">Choose a folder<input type="file" webkitdirectory @change="pick"></label>
        </div>
        <p class="bs-quiet">JPG pictures become WebP.<template v-if="limited"> Up to ${MOST} files at a time.</template></p>
      </div>
      <cdx-message v-if="problem" type="warning" role="alert">{{ problem }}</cdx-message>

      <template v-if="form.files.length">
        <fieldset class="bs-all">
          <legend>For all files</legend>
          <p class="bs-quiet">Used wherever a file has nothing of its own below.</p>
          <cdx-field v-if="licenses.length">
            <template #label>License</template>
            <cdx-select v-model:selected="form.license" :menu-items="choices" aria-label="License for all files"></cdx-select>
          </cdx-field>
          <cdx-field>
            <template #label>Source</template>
            <cdx-text-input v-model="form.source" @keydown.enter.prevent></cdx-text-input>
          </cdx-field>
          <cdx-field>
            <template #label>Description</template>
            <cdx-text-area v-model="form.description" rows="2"></cdx-text-area>
          </cdx-field>
          <details>
            <summary>Rename files</summary>
            <div class="bs-rename">
              <cdx-field>
                <template #label>Find</template>
                <template #description>Leave empty to add text in front.</template>
                <cdx-text-input v-model="find" @keydown.enter.prevent></cdx-text-input>
              </cdx-field>
              <cdx-field>
                <template #label>Replace with</template>
                <cdx-text-input v-model="put" @keydown.enter.prevent></cdx-text-input>
              </cdx-field>
              <cdx-checkbox v-model="regex">Use a regular expression</cdx-checkbox>
              <cdx-message v-if="renameProblem" type="error" role="alert">{{ renameProblem }}</cdx-message>
              <cdx-button type="button" :disabled="!find && !put" @click="rename">Rename{{ changes ? ' ' + changes + (changes === 1 ? ' file' : ' files') : '' }}</cdx-button>
            </div>
          </details>
        </fieldset>

        <p><strong>{{ form.files.length }} {{ form.files.length === 1 ? 'file' : 'files' }}</strong><template v-if="preparing">, {{ preparing }} still being prepared</template></p>
        <ol ref="cards" class="bs-cards">
          <bs-upload-card v-for="card in shown" :key="card.key" :card="card" :licenses="cardChoices" :source="form.source" :description="form.description" @remove="remove(card)"></bs-upload-card>
        </ol>
        <cdx-button v-if="form.files.length > limit" type="button" @click="limit += ${SHOW}">Show more ({{ form.files.length - limit }} left)</cdx-button>
      </template>
    </div>`,
});
