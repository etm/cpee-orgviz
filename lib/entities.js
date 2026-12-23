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

// Units and roles tabs: name and parents (schema lib/entity.rng), plus the
// members with their roles (for a unit) or units (for a role). Uses editor.js.

var OrgEntities = {};

OrgEntities.OTHER = { unit: 'role', role: 'unit' };

// doc: organisation XML document, type: 'unit' or 'role', list and detail:
// the two areas, rng: the schema, save(newdoc) and show(type,id): see
// OrgEditor.render. Returns { select(id), changed() }.
OrgEntities.render = (doc,type,list,detail,rng,save,show) => {
  const other = OrgEntities.OTHER[type];
  const all = (d) => $(d).find('organisation > ' + type + 's > ' + type).toArray();
  const parents = (u) => $(u).children('parent').toArray().map((p) => p.textContent);

  return OrgEditor.render({
    doc: doc, type: type, list: list, detail: detail, rng: rng, save: save, show: show,
    all: all,
    filterby: ['name', 'parents'],
    columns: (u) => [['parents', parents(u).join(', ')]],
    // all others of the type are the possible parents
    prepare: (schema,u) => {
      OrgEditor.values(schema, schema.getElementsByTagNameNS(OrgEditor.RNGNS, 'choice')[0], all(doc).filter((o) => o !== u).map((o) => o.getAttribute('id')));
    },
    // one row per subject, its roles in this unit (or units in this role)
    extra: (u) => {
      const id = u.getAttribute('id');
      const mbody = $(detail).find('table.members tbody').empty();
      $(doc).find('subjects > subject').each((_,s) => {
        const others = $(s).children('relation').toArray().filter((r) => r.getAttribute(type) == id).map((r) => r.getAttribute(other)).uniq();
        if (others.length == 0) { return; }
        const tr = $('<tr><td data-class="name"><i class="uidash-icon-user"></i> </td><td data-class="others"></td></tr>');
        tr.find('[data-class=name]').append(OrgEditor.link('subject', s.getAttribute('id')));
        const td = tr.find('[data-class=others]');
        others.forEach((o,i) => {
          if (i > 0) { td.append(', '); }
          td.append(OrgEditor.link(other, o));
        });
        mbody.append(tr);
      });
      $(detail).find('.nomembers').toggleClass('hidden', mbody.children().length > 0);
      $(detail).find('table.members').toggleClass('hidden', mbody.children().length == 0);
    },
    check: () => {},
    container: (d) => $(d).find('organisation > ' + type + 's')[0],
    create: (e) => { e.appendChild(e.ownerDocument.createElementNS(e.namespaceURI, 'permissions')); },
    // no longer a parent of others, relations of subjects with it go
    remove: (ndoc,id) => {
      all(ndoc).forEach((o) => {
        $(o).children('parent').each((_,p) => { if (p.textContent == id) { o.removeChild(p); } });
      });
      $(ndoc).find('subjects > subject > relation').each((_,r) => {
        if (r.getAttribute(type) == id) { r.parentNode.removeChild(r); }
      });
    },
    // parents of others and relations of subjects
    rename: (ndoc,old,nid) => {
      all(ndoc).forEach((o) => {
        $(o).children('parent').each((_,p) => { if (p.textContent == old) { p.textContent = nid; } });
      });
      $(ndoc).find('subjects > subject > relation').each((_,r) => {
        if (r.getAttribute(type) == old) { r.setAttribute(type, nid); }
      });
    }
  });
};
