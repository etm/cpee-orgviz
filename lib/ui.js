/*
  This file is part of CPEE-ORGVIZ.

  CPEE-ORGVIZ is free software: you can redistribute it and/or modify it under
  the terms of the GNU Lesser General Public License as published by the Free
  Software Foundation, either version 3 of the License, or (at your option) any
  later version.

  CPEE-ORGVIZ is distributed in the hope that it will be useful, but WITHOUT
  ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
  FOR A PARTICULAR PURPOSE.  See the GNU Lesser General Public License for more
  details.

  You should have received a copy of the GNU Lesser General Public License
  along with CPEE-ORGVIZ (file LICENSE in the main directory). If not, see
  <http://www.gnu.org/licenses/>.
*/

// The page (index.html): graph, units, roles and subjects tabs for the
// organisation at the url given as parameter model. Parameters: model, view
// (flower or list), debug. All texts are in index.html.

$(document).ready(function() {
  const views = { flower: OrbitFlower, list: OrbitList };
  const params = $.query_params();
  const view = views[params.view] ? params.view : 'flower';
  let doc, rng, srng;
  const editors = {};

  // zoom of the graph: its size times zoom (the viewBox is the original size),
  // kept when it is rendered again {{{
  let zoom = 1;
  const zoomto = (z) => {
    zoom = Math.min(4, Math.max(0.25, z));
    const svg = $('#main ui-area.graph > svg')[0];
    const box = svg.viewBox.baseVal;
    if (!box || box.width == 0) { return; }
    svg.setAttribute('width', box.width * zoom);
    svg.setAttribute('height', box.height * zoom);
  };
  $('#main ui-area.graph').on('click', '.zoom .in', () => { zoomto(zoom * 1.25); });
  $('#main ui-area.graph').on('click', '.zoom .out', () => { zoomto(zoom / 1.25); });
  // }}}

  const render = () => {
    try {
      views[view].render(doc, $('#main ui-area.graph > svg'), $('#main ui-area.subjects'), $('template#graphfilter'), $('template#subjectline'), params.debug !== undefined);
      zoomto(zoom);
    } catch (e) {
      OrgEditor.dialogue('render-failed', null, { model: params.model, reason: e.message });
    }
    ['unit','role'].forEach((type) => {
      editors[type] = OrgEntities.render(doc, type, $('#' + type + 'list'), $('#' + type + 'detail'), rng, save, show);
    });
    editors.subject = OrgSubjects.render(doc, $('#subjectlist'), $('#subjectdetail'), srng, save, show);
  };
  // edit symbol in the subject list of the graph
  $('#main ui-area.subjects').on('click', 'i[data-subject]', function() { show('subject', $(this).attr('data-subject')); });
  // switch to the tab of a unit, role or subject and select it
  const show = (type,id) => {
    uidash_activate_tab($('#main > ui-tabbar > ui-tab[data-tab=' + type + 's]'));
    editors[type].select(id);
  };

  // the changed organisation is put back to the model url. If the location
  // does not support that, it is kept here, and can be downloaded. {{{
  let local = false;
  const keep = (ndoc) => {
    doc = ndoc;
    render();
  };
  const download_tab = () => {
    if ($('#main > ui-tabbar > ui-tab[data-tab=download]').length > 0) { return; }
    const parts = $(document.importNode($('template#download')[0].content, true)).children();
    const tab = parts.filter('ui-tab');
    $('#main > ui-tabbar > ui-behind').before(tab);
    $('#main > ui-content').append(parts.filter('ui-area'));
    uidash_fit_tabbar($('#main > ui-tabbar'));
    OrgEditor.dialogue('no-save', tab);
  };
  const filename = () => (params.model.split(/[?#]/)[0].split('/').pop() || 'organisation.xml');
  $('#main').on('click', 'ui-area.download button[name=download]', () => {
    const blob = new Blob([$(doc).serializePrettyXML()], { type: 'application/xml' });
    const a = $('<a></a>').attr({ href: URL.createObjectURL(blob), download: filename() });
    a[0].click();
    URL.revokeObjectURL(a.attr('href'));
  });
  const save = (ndoc) => {
    if (local) {
      keep(ndoc);
      return Promise.resolve();
    }
    saved = $(ndoc).serializePrettyXML(); // the change notification of this save is no external change
    return $.ajax({ url: params.model, type: 'PUT', contentType: 'application/xml', data: saved }).then(() => {
      keep(ndoc);
    }, (xhr) => {
      saved = undefined;
      // no PUT at this location (not allowed, not found, not implemented, or no server)
      if ([0, 403, 404, 405, 501].includes(xhr.status)) {
        local = true;
        keep(ndoc);
        download_tab();
        return;
      }
      return $.Deferred().reject(xhr);
    });
  }; // }}}

  // changes from elsewhere: if the location of the model sends change
  // notifications (server-sent events, e.g. cpee-dstore), it is loaded again
  // when it changes (like cpee-page-preview). Without local changes it is
  // shown at once; with unsaved details, or changes only kept locally, the
  // user is asked. Locations without server-sent events close the connection
  // at once, nothing happens. {{{
  let saved, es;
  const watch = () => {
    if (!window.EventSource) { return; }
    try { es = new EventSource(params.model); } catch (e) { return; }
    es.onmessage = (e) => {
      let ev;
      try { ev = JSON.parse(e.data); } catch (x) { return; }
      if (ev.op == 'update' || ev.op == 'append') { reload(); }
      if (ev.op == 'delete') { gone(); }
    };
  };
  // the model was deleted elsewhere: everything is blanked, and the browser
  // tab closes. Browsers only allow that for tabs opened by a script (or
  // without history), otherwise a bubble on the blank page says so
  const gone = () => {
    es.close();
    $('ui-dialogue.open').each((_,d) => { uidash_dialogue_close(d); });
    $('#main').remove();
    window.close();
    setTimeout(() => { if (!window.closed) { OrgEditor.dialogue('deleted'); } }, 100);
  };
  const reload = async () => {
    let text, ndoc;
    try {
      const res = await fetch(params.model, { cache: 'no-store' });
      if (!res.ok) { return; }
      text = await res.text();
      ndoc = uidash_parse_xml(text);
    } catch (e) { return; }
    if (saved !== undefined && text == saved) { // our own save
      saved = undefined;
      return;
    }
    if (text == $(doc).serializePrettyXML()) { return; }
    if (local || Object.values(editors).some((ed) => ed.changed())) {
      $('ui-dialogue.external-change').data('doc', ndoc);
      OrgEditor.dialogue('external-change', $('#main > ui-tabbar > ui-tab:not(.inactive)'));
      return;
    }
    keep(ndoc);
  };
  $('ui-dialogue.external-change').on('click', 'button', () => {
    const dlg = $('ui-dialogue.external-change');
    uidash_dialogue_close(dlg);
    keep(dlg.data('doc'));
  }); // }}}

  if (!params.model) {
    OrgEditor.dialogue('no-model');
    return;
  }
  Promise.all([
    $.ajax({ url: params.model, dataType: 'text' }),
    $.ajax({ url: 'lib/entity.rng', dataType: 'text' }),
    $.ajax({ url: 'lib/subject.rng', dataType: 'text' }),
    document.fonts.load('1em adwaita-sans'), // render when text and icons can be shown together
    document.fonts.load('1em uidash-icons')
  ]).then(([text,rtext,stext]) => {
    try {
      doc = uidash_parse_xml(text);
      rng = uidash_parse_xml(rtext);
      srng = uidash_parse_xml(stext);
    } catch (e) {
      OrgEditor.dialogue('load-failed', null, { model: params.model, reason: e.message });
      return;
    }
    render();
    watch();
  }, (xhr) => {
    OrgEditor.dialogue('load-failed', null, { model: params.model, reason: xhr.status + ' ' + xhr.statusText });
  });
});
