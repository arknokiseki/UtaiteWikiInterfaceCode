interface RoleConfig {
    icon: string;
    color: string;
}

interface FontAwesomeApi {
    dom: {
        i2svg: (params: { node: Node }) => void;
    };
}

declare global {
    interface Window {
        FontAwesome?: FontAwesomeApi;
    }
}

// --- Implementation ---

(function ($: JQueryStatic): void {
    'use strict';

    const ROLE_ICON_MAP: Record<string, RoleConfig> = {
        'user':              { icon: 'fa-user',            color: '#95a5a6' },
        'sysop':             { icon: 'fa-shield',          color: '#c0392b' },
        'suppress':          { icon: 'fa-eye-slash',       color: '#34495e' },
        'steward':           { icon: 'fa-scale-balanced',  color: '#f39c12' },
        'smweditor':         { icon: 'fa-pen-to-square',   color: '#00cec9' },
        'smwcurator':        { icon: 'fa-layer-group',     color: '#2980b9' },
        'rollbacker':        { icon: 'fa-rotate-left',     color: '#d35400' },
        'no-ipinfo':         { icon: 'fa-ban',             color: '#7f8c8d' },
        'interface-admin':   { icon: 'fa-code',            color: '#16a085' },
        'csmoderator':       { icon: 'fa-comments',        color: '#ff9f43' },
        'content-moderator': { icon: 'fa-broom',           color: '#6c5ce7' },
        'confirmed':         { icon: 'fa-circle-check',    color: '#16a085' },
        'commentadmin':      { icon: 'fa-comment-dots',    color: '#2ecc71' },
        'checkuser':         { icon: 'fa-user-secret',     color: '#2c3e50' },
        'chatmod':           { icon: 'fa-comment',         color: '#fd7e14' },
        'bureaucrat':        { icon: 'fa-crown',           color: '#8e44ad' },
        'bot':               { icon: 'fa-robot',           color: '#3498db' },
        'blockedfromchat':   { icon: 'fa-comment-slash',   color: '#e74c3c' },
        'autopatrolled':     { icon: 'fa-check-double',    color: '#27ae60' },
        'autoconfirmed':     { icon: 'fa-user-check',      color: '#1abc9c' }
    };

    /** True once the card has its list of groups */
    function iconizeRoles(root: Element): boolean {
        const list = root.querySelector('ul.citizen-userInfo-usergroups');
        if (!list) return false;

        list.classList.add('uw-role-icon-list');

        const items = list.querySelectorAll('li.citizen-userInfo-usergroup');
        for (let i = 0; i < items.length; i++) {
            const li = items[i] as HTMLElement;
            if (li.dataset.uwRoleIconized === '1') continue;

            const id = li.id || '';
            const m = id.match(/^group-(.+)-member$/);
            if (!m) continue;

            const key = m[1]; // e.g., 'interface-admin'
            const cfg = ROLE_ICON_MAP[key] || ROLE_ICON_MAP.user;

            const a = li.querySelector('a');
            if (!a) continue;

            if (a.querySelector('.uw-role-icon')) {
                li.dataset.uwRoleIconized = '1';
                continue;
            }

            // the role name moves into a tooltip; the link keeps only the icon
            const roleText = a.textContent!.trim();
            a.innerHTML = '';

            const badge = document.createElement('span');
            badge.className = 'uw-role-icon uw-tooltip-trigger';
            badge.style.backgroundColor = cfg.color;

            badge.setAttribute('data-tooltip', roleText);
            badge.setAttribute('aria-label', roleText);

            const icon = document.createElement('i');
            icon.className = 'fa-solid ' + cfg.icon;
            icon.setAttribute('aria-hidden', 'true');

            badge.appendChild(icon);
            a.appendChild(badge);

            li.classList.add('uw-role-icon-item');
            li.dataset.uwRoleIconized = '1';
        }

        if (window.FontAwesome && window.FontAwesome.dom && typeof window.FontAwesome.dom.i2svg === 'function') {
            window.FontAwesome.dom.i2svg({ node: list });
        }
        return true;
    }

    // The skin fills the user menu in after the page has loaded, once. Watch only until then.
    $(function () {
        // Cached gadgets can run before <body> exists, so the check waits for the page
        if (document.body.classList.contains('mw-mf') || window.innerWidth < 768) return;

        const card = document.getElementById('citizen-userMenu__card');
        if (!card || iconizeRoles(card)) return;
        const observer = new MutationObserver(function () {
            if (iconizeRoles(card)) observer.disconnect();
        });
        observer.observe(card, { childList: true, subtree: true });
    });

})(jQuery);