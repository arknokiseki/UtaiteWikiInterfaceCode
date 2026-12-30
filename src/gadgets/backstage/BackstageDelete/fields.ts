/** The tool's own part of the Choose step. The page registers the Codex components. */
export const fields = {
  props: { form: { type: Object, required: true }, api: { type: Object, default: null } },
  template: `
    <div>
      <cdx-checkbox v-model="form.talk">Delete their talk pages too</cdx-checkbox>
      <cdx-checkbox v-if="api && api.can('protect')" v-model="form.protect">Only let sysops and content moderators create these pages again</cdx-checkbox>
    </div>`,
};
