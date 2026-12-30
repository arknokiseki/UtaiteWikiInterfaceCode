/**
 * Sets up the tables with class "dataTable" or "datatable".
 *
 * Short tables (15 rows or fewer) show in full and load nothing. Longer ones get search,
 * pages and sorting from the DataTables library, which is only fetched when one is there.
 * On screens under 768px every table is a list of cards (see .dt-cards in Datatables.less),
 * except albums, which bring their own phone layout.
 */
import { initAlbumFilter } from './album-filter.js';
import { columnsMenu, type ColumnsApi } from './columns-menu.js';
import { once, trackNumber } from './shared.js';
import { addHeader, dropBrokenOrder, dropWikiSorting, isShort, labelCells, sortRows } from './table-prep.js';
import { readSearch, searchKey, writeSearch } from './url-search.js';

interface TableApi extends ColumnsApi {
  table(): { container(): HTMLElement };
  search(): string;
  search(value: string): TableApi;
  draw(): TableApi;
  page: { info(): { pages: number } };
}

declare const jQuery: any;
declare const mediaWiki: any;
declare global {
  interface Window {
    /** Set by the SonglistCRUD gadget when it is loaded. */
    SonglistRenderer?: { getOptions(table: unknown): Record<string, unknown> };
  }
}

(($, mw) => {
  // Same-origin, cacheable raw URL; change v= when Gadget-Datatables.js changes
  const LIBRARY = '/w/index.php?title=MediaWiki:Gadget-Datatables.js&action=raw&ctype=text/javascript&maxage=2592000&smaxage=2592000&v=dt-2.3.4-r-3.0.7-rg-1.6.0';

  const loadLibrary = once(() => ($.fn.DataTable ? Promise.resolve() : mw.loader.getScript(LIBRARY)));

  /** Column options from the header cells' classes. */
  const columnDefs = (table: HTMLTableElement): object[] => {
    const defs: object[] = [...table.tHead!.rows[0].cells].flatMap((th, targets) => {
      if (th.classList.contains('dt-type-numeric')) return [{ targets, type: 'num' }];
      if (th.classList.contains('dt-type-date')) return [{ targets, type: 'date' }];
      return [];
    });
    if (table.matches('.album-track-table') || table.closest('.tracklist')) defs.push({ targets: 0, type: 'track-number' });
    return defs;
  };

  const isSortable = (table: HTMLTableElement): boolean => table.matches('.sortable, .jquery-tablesorter');

  let count = 0;

  const initTable = (table: HTMLTableElement): void => {
    if ($.fn.DataTable.isDataTable(table)) return;
    $.fn.dataTable.ext.type.order['track-number-pre'] = trackNumber;
    dropWikiSorting(table);

    const $table = $(table);
    const isSonglist = /\bdt-songlist-/.test(table.className);
    const isAlbum = table.matches('.album-track-table');
    const cards = window.innerWidth < 768;
    const key = searchKey(table);
    if (cards) table.classList.add('dt-cards');

    // DataTables also reads data-* attributes on the table (data-page-length, data-order,
    // data-column-defs, data-row-group), and those win over these options.
    const options: Record<string, unknown> = {
      // Songlist tables have set widths; cards have no columns to fit.
      responsive: isSonglist || cards ? false : { details: { type: 'inline' } },
      // Albums have theirs in citizen-templates.less.
      autoWidth: !isSonglist && !isAlbum && !cards,
      deferRender: isSonglist,
      lengthChange: !cards,
      pageLength: cards ? 10 : window.innerWidth > 1600 ? 100 : 50,
      columnDefs: columnDefs(table),
      search: { search: readSearch(key) },
      // The same places as in the song lists; the Columns button joins the search box.
      layout: { topStart: 'search', topEnd: null, bottomStart: ['info', 'pageLength'], bottomEnd: 'paging' },
      language: {
        search: '',
        searchPlaceholder: 'Search table',
        info: '_START_–_END_ of _TOTAL_',
        infoEmpty: 'No entries',
        infoFiltered: '(filtered from _MAX_)',
        lengthMenu: 'Show _MENU_',
        zeroRecords: 'No matching entries <button type="button" class="dt-clear">Clear search</button>',
        paginate: { first: 'First', last: 'Last', next: 'Next', previous: 'Previous' },
      },
      ...(isSonglist ? window.SonglistRenderer?.getOptions($table) : undefined),
    };

    // With a single page there is nothing to turn to.
    const hidePaging = (dt: TableApi): void => {
      dt.table().container().classList.toggle('dt-one-page', dt.page.info().pages <= 1);
    };
    const dt: TableApi = $table.DataTable(options);
    const container = dt.table().container();
    hidePaging(dt);
    $table.on('draw.dt', () => hidePaging(dt));
    $table.on('search.dt', () => writeSearch(key, dt.search()));
    $table.on('click', '.dt-clear', () => {
      dt.search('').draw();
      container.querySelector<HTMLElement>('input[type=search]')?.focus();
    });

    if (!isSonglist) {
      container.querySelector('.dt-search input')?.setAttribute('aria-label', 'Search table');
      container.querySelector('.dt-layout-row')?.append(columnsMenu(dt, `dt-columns-${++count}`));
    }
  };

  /** MediaWiki asked for its sorter before us, so by now it is done with these tables. */
  const wikiSorter = (tables: HTMLTableElement[]): PromiseLike<unknown> =>
    (tables.some(isSortable) ? mw.loader.using('jquery.tablesorter') : Promise.resolve());

  const initAll = (tables: HTMLTableElement[]): Promise<void> => loadLibrary().then(() => wikiSorter(tables)).then(
    () => tables.forEach((table) => {
      try { initTable(table); } catch (e) { console.error('DataTables:', e); }
    }),
    // They stay plain tables; the next content on this page tries again.
    (e: unknown) => console.error('DataTables did not load:', e),
  );

  /** On phones a table waits, plain but readable, until the reader gets near it. */
  const whenNear = (tables: HTMLTableElement[]): void => {
    const observer = new IntersectionObserver((entries) => {
      const near = entries.filter((e) => e.isIntersecting).map((e) => e.target as HTMLTableElement);
      near.forEach((table) => observer.unobserve(table));
      if (near.length) void initAll(near);
    }, { rootMargin: '600px' });
    tables.forEach((table) => observer.observe(table));
  };

  const setUp = ($content: any): void => {
    const root: HTMLElement | undefined = $content[0];
    if (!root) return;
    root.querySelectorAll<HTMLElement>('.album-tracklist[data-sectioned="true"]').forEach(initAlbumFilter);

    const isMobile = document.body.classList.contains('mw-mf') || window.innerWidth < 768;
    const long = [...root.querySelectorAll<HTMLTableElement>('table.dataTable, table.datatable')].filter((table) => {
      if (table.classList.contains('dt-short') || $.fn.DataTable?.isDataTable(table)) return false;
      // Pages parsed before the song list views hide their table on mobile.
      if (isMobile && table.closest('.songlist-desktop')) return false;
      if (!addHeader(table)) return false;
      labelCells(table);
      dropBrokenOrder(table);
      if (!isShort(table)) return true;
      sortRows(table);
      table.classList.add('dt-short', 'dt-cards');
      return false;
    });
    if (!long.length) return;

    if (window.innerWidth < 768 && window.IntersectionObserver) whenNear(long);
    // Already loaded: no waiting, SonglistCRUD's refreshTable counts on that.
    else if ($.fn.DataTable && !long.some(isSortable)) long.forEach(initTable);
    else void initAll(long);
  };

  mw.hook('wikipage.content').add(setUp);
  // Fired by SonglistViewSwitch when a reader opens Table view. Unlike firing
  // wikipage.content again, this does not run every other gadget on the block.
  mw.hook('datatables.init').add(setUp);
})(jQuery, mediaWiki);
