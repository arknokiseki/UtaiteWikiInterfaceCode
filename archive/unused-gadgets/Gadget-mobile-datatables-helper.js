/*!
 ********************************************************************************
 *
 * DataTables helper.
 * Authors: 
 * - ark
 * 
 * This file has been synced with the shared repository on GitHub.
 * GitHub Repository: https://github.com/arknokiseki/UtaiteWikiInterfaceCode
 * Please do not edit this page directly.
 * 
 * Source code:
 * https://github.com/arknokiseki/UtaiteWikiInterfaceCode/blob/main/src/gadgets/core/datatables/mobile-datatables-helper.ts
 * 
 * [[Category:Scripts]]
 * 
 ********************************************************************************/
(($, mw) => {
  const { trackNumber, once, initAlbumFilter } = window.uwTables;
  const DATATABLES_GADGET_URL = "/w/index.php?title=MediaWiki:Gadget-Mobile-Datatables.js&action=raw&ctype=text/javascript&maxage=2592000&smaxage=2592000&v=dt-mobile-1";
  let libLoaded = false;
  const tablesInitialized = /* @__PURE__ */ new WeakSet();
  const registerCustomSorting = () => {
    if (!$.fn || !$.fn.dataTable || !$.fn.dataTable.ext) {
      return false;
    }
    $.fn.dataTable.ext.type.order["track-number-pre"] = trackNumber;
    return true;
  };
  const ensureDataTablesLib = once(() => {
    const ready = () => {
      libLoaded = true;
      registerCustomSorting();
    };
    if ($.fn && $.fn.DataTable && $.fn.dataTable && $.fn.dataTable.Responsive) {
      ready();
      return Promise.resolve();
    }
    return mw.loader.getScript(DATATABLES_GADGET_URL).then(() => new Promise((resolve) => {
      setTimeout(() => {
        ready();
        resolve();
      }, 200);
    }), (err) => {
      console.error("Failed to load DataTables gadget:", err);
      throw err;
    });
  });
  const addLoadingOverlay = (table) => {
    var _a;
    if ((_a = table.parentElement) == null ? void 0 : _a.classList.contains("datatable-lazy-wrapper")) {
      return;
    }
    const wrapper = document.createElement("div");
    wrapper.className = "datatable-lazy-wrapper";
    wrapper.style.cssText = "position: relative; min-height: 200px;";
    const overlay = document.createElement("div");
    overlay.className = "datatable-lazy-overlay";
    overlay.style.cssText = "position: absolute; top: 0; left: 0; right: 0; bottom: 0; background: rgba(255, 255, 255, 0.8); display: flex; align-items: center; justify-content: center; z-index: 1000;";
    const spinner = document.createElement("div");
    spinner.style.cssText = "text-align: center;";
    spinner.innerHTML = '<i class="fa-solid fa-spinner fa-spin" style="font-size: 2em; color: #0645ad;"></i><div style="margin-top: 10px; font-size: 14px; color: #555;">Loading table...</div>';
    overlay.appendChild(spinner);
    if (table.parentNode) {
      table.parentNode.insertBefore(wrapper, table);
    }
    wrapper.appendChild(table);
    wrapper.appendChild(overlay);
  };
  const removeLoadingOverlay = (table) => {
    const wrapper = table.closest(".datatable-lazy-wrapper");
    if (wrapper) {
      const overlay = wrapper.querySelector(".datatable-lazy-overlay");
      if (overlay) {
        overlay.remove();
      }
    }
  };
  const addModalStyling = () => {
    if (!document.getElementById("datatables-modal-style")) {
      const style = document.createElement("style");
      style.id = "datatables-modal-style";
      style.textContent = "div.dtr-modal div.dtr-modal-display { background-color: var(--theme-page-background-color) !important; }";
      document.head.appendChild(style);
    }
  };
  const isMobileView = document.body.classList.contains("mw-mf") || document.body.classList.contains("is-mobile-device") || window.innerWidth < 768;
  const initializeTable = (table) => {
    if (!libLoaded || !$.fn.DataTable || !$.fn.dataTable.Responsive) {
      console.warn("DataTables or Responsive not loaded");
      return;
    }
    if ($.fn.DataTable.isDataTable(table) || tablesInitialized.has(table)) {
      removeLoadingOverlay(table);
      return;
    }
    let thead = table.querySelector("thead");
    if (!thead) {
      thead = document.createElement("thead");
      table.insertBefore(thead, table.firstChild);
      const headerRow = table.querySelector("tr.thead") || table.querySelector("tr");
      if (headerRow) {
        thead.appendChild(headerRow);
      }
    }
    let tbody = table.querySelector("tbody");
    if (!tbody) {
      tbody = document.createElement("tbody");
      const rows = Array.from(table.querySelectorAll("tr")).filter((row) => {
        return thead && !thead.contains(row);
      });
      rows.forEach((row) => {
        tbody.appendChild(row);
      });
      table.appendChild(tbody);
    }
    if (!table.style.width || table.style.width.indexOf("100%") === -1) {
      table.style.width = "100%";
    }
    const isAlbumTrackTable = table.classList.contains("album-track-table");
    try {
      const options = {
        responsive: {
          details: {
            display: DataTable.Responsive.display.modal({
              header: (row) => {
                const data = row.data();
                if (isAlbumTrackTable) {
                  return "Details for " + (data[3] || "") + " - " + (data[1] || "");
                }
                return "Details for " + (data[0] || "") + " " + (data[1] || "");
              }
            }),
            type: "inline",
            renderer: DataTable.Responsive.renderer.tableAll(),
            target: ""
          }
        },
        autoWidth: false,
        scrollX: false,
        pageLength: 10,
        deferRender: true,
        lengthChange: false,
        layout: {
          topEnd: "search",
          bottomStart: "info",
          bottomEnd: "paging"
        },
        language: {
          info: "Showing _START_ to _END_ of _TOTAL_ entries",
          infoEmpty: "Showing 0 to 0 of 0 entries",
          search: "Search:",
          paginate: {
            first: "First",
            last: "Last",
            next: "Next",
            previous: "Previous"
          }
        }
      };
      const isTracklistTable = table.closest(".tracklist") !== null;
      const columnDefs = [];
      if (isTracklistTable) {
        columnDefs.push({
          targets: 0,
          type: "track-number"
        });
      }
      if (columnDefs.length > 0) {
        options.columnDefs = columnDefs;
      }
      let groupColumnIndex = -1;
      if (isTracklistTable) {
        const headers = table.querySelectorAll("thead th");
        headers.forEach((header, i) => {
          var _a;
          if (((_a = header.textContent) == null ? void 0 : _a.trim()) === "Group") {
            groupColumnIndex = i;
          }
        });
      }
      if (groupColumnIndex !== -1 && !table.getAttribute("data-order")) {
        options.order = [[groupColumnIndex, "asc"]];
      }
      const pageLength = table.getAttribute("data-page-length");
      if (pageLength) {
        options.pageLength = parseInt(pageLength, 10);
      }
      const orderData = table.getAttribute("data-order");
      if (orderData) {
        try {
          const cleanOrder = orderData.replace(/&quot;/g, '"');
          options.order = JSON.parse(cleanOrder);
        } catch (e) {
          console.warn("Failed to parse order:", e);
        }
      }
      if (table.hasAttribute("data-search-panes") && !$.fn.dataTable.SearchPanes) {
        table.removeAttribute("data-search-panes");
      }
      const $table = $(table);
      const dataTable = $table.DataTable(options);
      tablesInitialized.add(table);
      removeLoadingOverlay(table);
      setTimeout(() => {
        try {
          if (dataTable.responsive) {
            dataTable.responsive.recalc();
          }
        } catch (e) {
          console.warn("Recalc error:", e);
        }
      }, 250);
    } catch (error) {
      console.error("Error initializing DataTable:", error);
      removeLoadingOverlay(table);
    }
  };
  const setupLazyLoading = (tables) => {
    if (!window.IntersectionObserver) {
      tables.forEach((table) => {
        initializeTable(table);
      });
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const table = entry.target;
            observer.unobserve(table);
            ensureDataTablesLib().then(() => {
              initializeTable(table);
            });
          }
        });
      },
      {
        rootMargin: "50px",
        threshold: 0.01
      }
    );
    tables.forEach((table) => {
      observer.observe(table);
    });
  };
  const initializeAllTables = () => {
    const tables = Array.from(
      document.querySelectorAll("table.dataTable, table.datatable")
    ).filter((table) => !table.closest(".songlist-desktop"));
    if (tables.length === 0) {
      return;
    }
    ensureDataTablesLib().then(() => {
      addModalStyling();
      if (tables[0]) {
        initializeTable(tables[0]);
      }
      for (let i = 1; i < tables.length; i++) {
        addLoadingOverlay(tables[i]);
      }
      if (tables.length > 1) {
        setupLazyLoading(tables.slice(1));
      }
    }).catch((err) => {
      console.error("Failed to load DataTables:", err);
    });
  };
  const applySonglistMobileView = ($content) => {
    const scope = $content ? $content[0] : document;
    scope.querySelectorAll(".songlist-desktop").forEach((el) => {
      el.style.display = "none";
    });
    scope.querySelectorAll(".songlist-mobile").forEach((el) => {
      el.style.display = "block";
    });
  };
  const init = () => {
    if (!isMobileView) {
      return;
    }
    applySonglistMobileView(null);
    initializeAllTables();
  };
  mw.loader.using(["jquery"]).then(() => {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init);
    } else {
      init();
    }
  });
  mw.hook("wikipage.content").add(($content) => {
    if (!isMobileView) {
      return;
    }
    applySonglistMobileView($content);
    const contentEl = $content[0];
    if (!contentEl) return;
    contentEl.querySelectorAll('.album-tracklist[data-sectioned="true"]').forEach(initAlbumFilter);
    const tables = Array.from(
      contentEl.querySelectorAll("table.dataTable, table.datatable")
    ).filter((table) => !table.closest(".songlist-desktop"));
    if (tables.length === 0) {
      return;
    }
    ensureDataTablesLib().then(() => {
      addModalStyling();
      if (tables[0] && !$.fn.DataTable.isDataTable(tables[0])) {
        initializeTable(tables[0]);
      }
      if (tables.length > 1) {
        for (let i = 1; i < tables.length; i++) {
          if (!$.fn.DataTable.isDataTable(tables[i])) {
            addLoadingOverlay(tables[i]);
          }
        }
        setupLazyLoading(tables.slice(1));
      }
    }).catch((err) => {
      console.error("Failed to load DataTables:", err);
    });
  });
})(jQuery, mediaWiki);