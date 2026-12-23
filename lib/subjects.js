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

// Subjects tab: name, uid and relations (unit and role, schema lib/subject.rng).
// Uses editor.js.

var OrgSubjects = {};

// doc: organisation XML document, list and detail: the two areas, rng: the
// schema, save(newdoc) and show(type,id): see OrgEditor.render. Returns
// { select(id), changed() }.
OrgSubjects.render = (doc,list,detail,rng,save,show) => {
  const ids = (type) => $(doc).find('organisation > ' + type + 's > ' + type).toArray().map((e) => e.getAttribute('id'));
  const relations = (s,attr) => $(s).children('relation').toArray().map((r) => r.getAttribute(attr)).uniq();

  return OrgEditor.render({
    doc: doc, type: 'subject', list: list, detail: detail, rng: rng, save: save, show: show,
    all: (d) => $(d).find('organisation > subjects > subject').toArray(),
    filterby: ['name', 'uid'],
    icon: 'uidash-icon-user',
    columns: (s) => [['uid', s.getAttribute('uid') || ''], ['units', relations(s,'unit').length], ['roles', relations(s,'role').length]],
    // all units and roles are possible in a relation
    prepare: (schema) => {
      Array.from(schema.getElementsByTagNameNS(OrgEditor.RNGNS, 'choice')).forEach((c) => {
        OrgEditor.values(schema, c, ids(c.parentNode.getAttribute('name')));
      });
    },
    extra: () => {},
    check: (s) => {
      if ($(s).children('relation').length == 0) { throw new OrgEditor.Problem('no-relation'); }
    },
    rename: () => {}, // nothing references a subject
    container: (d) => $(d).find('organisation > subjects')[0],
    create: () => {},
    remove: () => {}
  });
};
