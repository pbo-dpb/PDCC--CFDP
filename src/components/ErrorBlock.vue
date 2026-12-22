<template>
    <div
        role="alert"
        class="prose max-w-none rounded-sm bg-red-100 p-4 font-semibold text-red-800"
        v-html="renderedMessage"></div>
</template>
<script>
    import { useWorkbookStore } from "../stores/workbook.js";

    import { marked } from "marked";

    export default {
        props: {
            /** Defaults to the error that prevented the workbook from loading. */
            message: String,
        },

        setup() {
            const workbookStore = useWorkbookStore();
            return { workbookStore };
        },

        computed: {
            renderedMessage() {
                return marked.parse(
                    `⚠️ ${this.message ?? this.workbookStore.error}`,
                );
            },
        },
    };
</script>
