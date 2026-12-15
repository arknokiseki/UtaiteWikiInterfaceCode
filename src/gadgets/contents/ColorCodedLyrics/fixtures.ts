/** EmbedVideo 4.3.0's markup for {{#ev:youtube|ID}} before the video is loaded */
export const FIGURE = `<figure class="embedvideo" data-service="youtube" data-mw-iframeconfig='{"src":"https://www.youtube-nocookie.com/embed/ID?autoplay=1"}'>
<div class="embedvideo-wrapper"><div class="embedvideo-consent" data-show-privacy-notice="1" data-remember-consent="">
<div class="embedvideo-overlay"><div class="embedvideo-loader"><button type="button" class="embedvideo-loader__fakeButton">Load video</button>
<div class="embedvideo-loader__footer"><div class="embedvideo-loader__service">YouTube</div></div></div>
<div class="embedvideo-privacyNotice hidden"><div class="embedvideo-privacyNotice__content">YouTube might collect personal data. <a href="https://www.youtube.com/howyoutubeworks/privacy/" class="embedvideo-privacyNotice__link">Privacy Policy</a></div>
<div class="embedvideo-privacyNotice__buttons"><button class="embedvideo-privacyNotice__continue">Continue</button><button class="embedvideo-privacyNotice__dismiss">Dismiss</button></div></div></div></div></div></figure>`;
