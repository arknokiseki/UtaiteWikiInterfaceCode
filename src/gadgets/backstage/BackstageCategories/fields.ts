/** The tool's own part of the Choose step. The page registers the Codex components. */
export const fields = {
  props: { form: { type: Object, required: true }, api: { type: Object, default: null } },
  data: () => ({
    whats: [
      { value: 'change', label: 'Change categories on a list of pages' },
      { value: 'rename', label: 'Rename a category and update its members' },
    ],
    modes: [
      { value: 'add', label: 'Add' },
      { value: 'remove', label: 'Remove' },
      { value: 'replace', label: 'Replace' },
    ],
  }),
  methods: {
    more(this: any) { this.form.changes.push({ mode: 'add', name: '', to: '' }); },
  },
  template: `
    <cdx-field>
      <template #label>What do you want to do?</template>
      <cdx-select v-model:selected="form.what" :menu-items="whats"></cdx-select>
    </cdx-field>
    <template v-if="form.what === 'change'">
      <fieldset v-for="(change, i) in form.changes" :key="i" class="bs-change">
        <legend class="bs-hidden">Change {{ i + 1 }}</legend>
        <cdx-select v-model:selected="change.mode" :menu-items="modes" :aria-label="'Type of change ' + (i + 1)"></cdx-select>
        <cdx-text-input v-model="change.name" :aria-label="change.mode === 'replace' ? 'Old category' : 'Category'"
          :placeholder="change.mode === 'replace' ? 'Old category' : 'Category'"></cdx-text-input>
        <cdx-text-input v-if="change.mode === 'replace'" v-model="change.to" aria-label="New category" placeholder="New category"></cdx-text-input>
        <cdx-button v-if="form.changes.length > 1" type="button" weight="quiet" @click="form.changes.splice(i, 1)"
          :aria-label="'Take out change ' + (i + 1)">Take out</cdx-button>
      </fieldset>
      <cdx-button type="button" @click="more">Add another change</cdx-button>
    </template>
    <template v-else>
      <cdx-field>
        <template #label>Category to rename</template>
        <cdx-text-input v-model="form.from"></cdx-text-input>
      </cdx-field>
      <cdx-field>
        <template #label>New name</template>
        <cdx-text-input v-model="form.to"></cdx-text-input>
      </cdx-field>
      <cdx-checkbox v-if="api && api.can('suppressredirect')" v-model="form.redirect">Leave a redirect at the old name</cdx-checkbox>
    </template>`,
};
