/**
 * Discord Widget Integration
 * @version 1.1.7
 * Ported from Vocaloid Lyrics Wiki common.js
 */

(function ($: JQueryStatic, mw: any): void {
    'use strict';

    mw.hook('wikipage.content').add(function (): void {
        const $widgetElement = $("#discord-widget");
        if (!$widgetElement.length || $widgetElement.find("iframe").length) {
            return;
        }

        // Extract data attributes (jQuery automatically parses numbers)
        const id = String($widgetElement.data("id"));
        const theme = $widgetElement.data("theme") === "light" ? "light" : "dark";

        // Any editor can write these attributes, so only a Discord server ID gets into the URL
        if (!/^\d{17,20}$/.test(id)) {
            return;
        }

        // Create iframe with specific permissions required for Discord widgets
        const $iframe = $("<iframe>", {
            src: `https://discord.com/widget?id=${id}&theme=${theme}`,
            width: $widgetElement.data("width") as string | number,
            height: $widgetElement.data("height") as string | number,
            allowtransparency: "true",
            frameborder: "0",
            sandbox: "allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts"
        });

        $widgetElement.empty().append($iframe);
    });

})(jQuery, mediaWiki);
