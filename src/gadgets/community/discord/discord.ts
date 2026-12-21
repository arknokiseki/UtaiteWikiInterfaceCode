/**
 * Discord Widget Integration
 * @version 1.1.7
 * Ported from Vocaloid Lyrics Wiki common.js
 */

(function ($: JQueryStatic): void {
    'use strict';

    const $widgetElement = $("#discord-widget");

    // Guard clause: Exit if the container doesn't exist on the page
    if (!$widgetElement.length) {
        return;
    }

    // Extract data attributes (jQuery automatically parses numbers)
    const id = String($widgetElement.data("id"));
    const theme = $widgetElement.data("theme") === "light" ? "light" : "dark";
    const width = $widgetElement.data("width") as string | number;
    const height = $widgetElement.data("height") as string | number;

    // Any editor can write these attributes, so only a Discord server ID gets into the URL
    if (!/^\d{17,20}$/.test(id)) {
        return;
    }

    const src = `https://discord.com/widget?id=${id}&theme=${theme}`;

    // Create iframe with specific permissions required for Discord widgets
    const $iframe = $("<iframe>", {
        src: src,
        width: width,
        height: height,
        allowtransparency: "true",
        frameborder: "0",
        sandbox: "allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts"
    });

    $widgetElement.empty().append($iframe);

})(jQuery);