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

// Common part of the units, roles and subjects tabs: a list on the left,
// details of the selected element on the right, edited with relaxngui. Saving
// puts a changed copy of the whole document. Uses relaxngui.js.

var OrgEditor = {};

OrgEditor.RNGNS = 'http://relaxng.org/ns/structure/1.0';

// adds the ids as values of a choice of the schema
OrgEditor.values = (schema,choice,ids) => { // {{{
  ids.forEach((id) => {
    const v = schema.createElementNS(OrgEditor.RNGNS, 'value');
    v.textContent = id;
    choice.appendChild(v);
  });
}; // }}}

// shows the ui-dialogue of the page with class name next to target (or, if it
// is not visible, at the top of the page), values fill its elements with the
// classes of their keys
OrgEditor.dialogue = (name,target,values) => { // {{{
  const dlg = $('ui-dialogue.' + name);
  Object.entries(values || {}).forEach(([k,v]) => { dlg.find('.' + k).text(v); });
  let tar = $(target).filter(':visible').first();
  if (tar.length == 0) { tar = $('#dialogue_anchor'); }
  uidash_dialogue(dlg, tar);
  return dlg;
}; // }}}

// a check that fails: the name of the dialogue to show, and its values
OrgEditor.Problem = class {
  constructor(dialogue,values) {
    this.dialogue = dialogue;
    this.values = values || {};
  }
};

// link to a unit, role or subject, handled by show(type,id)
OrgEditor.link = (type,id) => {
  return $('<a href="#"></a>').text(id).attr('data-type', type).attr('data-id', id);
};

// o.doc: organisation XML document, o.type: unit, role or subject, o.list and
// o.detail: the two areas, o.rng: the schema (XMLDocument), o.save(newdoc):
// stores a changed document, returns a promise, o.show(type,id): a link was
// clicked. o.filterby: the columns (classes) the filter searches, o.icon
// (optional): class of an icon in front of the names. Hooks:
// o.all(doc): the elements, o.columns(e): [[class,text],...]
// for the list after the name, o.prepare(schema,e): adapt the schema,
// o.extra(e): fill more of the details, o.check(e): throws an
// OrgEditor.Problem if the edited element e is not valid,
// o.rename(ndoc,old,nid): update references, o.container(ndoc): the element
// new ones are added to, o.create(e): fill a new element (it has its id),
// o.remove(ndoc,id): remove references to a deleted one.
// Returns { select(id), changed(): the details have unsaved changes }.
OrgEditor.render = (o) => {
  const list = $(o.list);
  const detail = $(o.detail);
  const form = detail.find('.form');
  let gui;

  const byid = (d,id) => o.all(d).find((u) => u.getAttribute('id') == id);
  const selected = () => list.data('selected');
  const error = (name,values) => OrgEditor.dialogue(name, detail.find('button[name=save]'), values);
  const changed = (yes) => { detail.find('button[name=save], button[name=revert]').prop('disabled', !yes); };

  // list {{{
  const tbody = list.find('table tbody').empty();
  o.all(o.doc).forEach((u) => {
    const id = u.getAttribute('id');
    const tr = $('<tr><td data-class="name"></td></tr>').attr('data-id', id);
    const name = tr.find('[data-class=name]');
    if (o.icon) { name.append($('<i></i>').addClass(o.icon), ' '); }
    name.append(document.createTextNode(id));
    o.columns(u).forEach(([cls,text]) => { tr.append($('<td></td>').attr('data-class', cls).text(text)); });
    tr.toggleClass('selected', id == selected());
    tbody.append(tr);
  }); // }}}

  // filter: rows that contain all words in the filterby columns {{{
  const filter = () => {
    const words = (list.find('input.filter').val() || '').toLowerCase().split(/\s+/).filter((w) => w != '');
    tbody.children().each((_,tr) => {
      const text = o.filterby.map((c) => $(tr).children('[data-class=' + c + ']').text().toLowerCase()).join(' ');
      $(tr).toggleClass('hidden', !words.every((w) => text.includes(w)));
    });
  }; // }}}

  // sort by the column of a clicked header, again for descending {{{
  const sort = () => {
    const s = list.data('sort');
    list.find('thead th i.sort').remove();
    if (!s) { return; }
    const val = (tr) => $(tr).children('[data-class=' + s.col + ']').text();
    const rows = tbody.children().toArray().sort((a,b) => {
      const x = val(a), y = val(b);
      const c = (x != '' && y != '' && !isNaN(x) && !isNaN(y)) ? x - y : x.localeCompare(y);
      return s.asc ? c : -c;
    });
    tbody.append(rows);
    list.find('thead th[data-class=' + s.col + ']').append($('<i class="sort"></i>').addClass(s.asc ? 'uidash-icon-ascending' : 'uidash-icon-descending'));
  };
  sort();
  filter();
  // }}}

  // details of the selected one {{{
  const fill = () => {
    const u = byid(o.doc, selected());
    detail.find('.nothing').first().toggleClass('hidden', !!u);
    detail.find('.detail').toggleClass('hidden', !u);
    form.empty();
    gui = undefined;
    if (!u) { return; }
    detail.find('.head h1').text(u.getAttribute('id'));

    const schema = o.rng.cloneNode(true);
    schema.documentElement.setAttribute('name', o.type);
    o.prepare(schema, u);
    gui = new RelaxNGui(schema, form);
    gui.content(uidash_parse_xml($(u).serializeXML())); // a string would be parsed as html
    o.extra(u);
    changed(false);
  };
  const select = (id) => {
    list.data('selected', id);
    list.find('tbody tr').each((_,tr) => { $(tr).toggleClass('selected', $(tr).attr('data-id') == id); });
    fill();
  };
  // }}}

  // a changed copy of the document {{{
  const apply = () => {
    const old = selected();
    const nu = gui.save().documentElement;
    const nid = (nu.getAttribute('id') || '').trim();
    if (nid == '') { throw new OrgEditor.Problem('name-empty'); }
    if (nid != old && byid(o.doc, nid)) { throw new OrgEditor.Problem('name-exists', { type: o.type, id: nid }); }
    nu.setAttribute('id', nid);
    nu.removeAttributeNS('http://www.w3.org/2000/xmlns/', 'xmlns'); // same namespace as the organisation
    o.check(nu);

    const ndoc = o.doc.cloneNode(true);
    const u = byid(ndoc, old);
    u.parentNode.replaceChild(ndoc.importNode(nu, true), u);
    if (nid != old) { o.rename(ndoc, old, nid); }
    return [ndoc, nid];
  }; // }}}

  list.off('.orgeditor').on('click.orgeditor', 'tbody tr', function() { select($(this).attr('data-id')); });
  list.on('input.orgeditor', 'input.filter', filter);
  list.on('click.orgeditor', '.filterbox i.clear', () => { list.find('input.filter').val('').trigger('focus'); filter(); });
  list.on('click.orgeditor', 'thead th[data-class]', function() {
    const col = $(this).attr('data-class');
    const s = list.data('sort');
    list.data('sort', { col: col, asc: !(s && s.col == col && s.asc) });
    sort();
  });
  form.off('.orgeditor').on('relaxngui_change.orgeditor input.orgeditor', () => { changed(gui && gui.has_changed()); });
  detail.off('.orgeditor');
  detail.on('click.orgeditor', 'a[data-type]', function(e) {
    e.preventDefault();
    o.show($(this).attr('data-type'), $(this).attr('data-id'));
  });
  detail.on('click.orgeditor', 'button[name=revert]', fill);
  detail.on('click.orgeditor', 'button[name=save]', () => {
    let ndoc, nid;
    try {
      [ndoc, nid] = apply();
    } catch (e) {
      if (!(e instanceof OrgEditor.Problem)) { throw e; }
      error(e.dialogue, e.values);
      return;
    }
    const old = selected();
    changed(false);
    list.data('selected', nid); // save renders again, with the new name
    o.save(ndoc).then(() => {}, (xhr) => {
      list.data('selected', old);
      changed(true);
      error('save-failed', { reason: xhr.status ? xhr.status + ' ' + xhr.statusText : xhr });
    });
  });

  // create: the dialogue of the type asks for the name, an existing one is
  // selected instead {{{
  const dlg = $('ui-dialogue.new[data-kind=' + o.type + ']');
  list.on('click.orgeditor', 'thead tr.new', function() {
    uidash_dialogue(dlg, $(this).find('td[data-class=add] i'));
    dlg.find('input').val('').trigger('focus');
  });
  const create = () => {
    const inp = dlg.find('input');
    const id = inp.val().trim();
    if (!inp[0].reportValidity() || id == '') { return; }
    uidash_dialogue_close(dlg);
    if (byid(o.doc, id)) {
      select(id);
      return;
    }
    const ndoc = o.doc.cloneNode(true);
    const c = o.container(ndoc);
    const e = ndoc.createElementNS(c.namespaceURI, o.type);
    e.setAttribute('id', id);
    o.create(e);
    c.appendChild(e);
    const old = selected();
    list.data('selected', id); // save renders again, with the new one
    o.save(ndoc).then(() => {}, (xhr) => {
      list.data('selected', old);
      error('save-failed', { reason: xhr.status ? xhr.status + ' ' + xhr.statusText : xhr });
    });
  };
  dlg.off('.orgeditor');
  dlg.on('click.orgeditor', 'button', create);
  dlg.on('keydown.orgeditor', 'input', (ev) => { if (ev.key == 'Enter') { ev.preventDefault(); create(); } });
  // }}}

  // delete the selected one, after asking {{{
  const ddlg = $('ui-dialogue.delete[data-kind=' + o.type + ']');
  detail.on('click.orgeditor', 'button[name=delete]', function() {
    ddlg.find('.id').text(selected());
    uidash_dialogue(ddlg, this);
  });
  ddlg.off('.orgeditor').on('click.orgeditor', 'button', () => {
    uidash_dialogue_close(ddlg);
    const id = selected();
    const ndoc = o.doc.cloneNode(true);
    const u = byid(ndoc, id);
    u.parentNode.removeChild(u);
    o.remove(ndoc, id);
    list.removeData('selected');
    o.save(ndoc).then(() => {}, (xhr) => {
      list.data('selected', id);
      error('save-failed', { reason: xhr.status ? xhr.status + ' ' + xhr.statusText : xhr });
    });
  });
  // }}}

  fill();
  return { select: select, changed: () => !!(gui && gui.has_changed()) };
};
