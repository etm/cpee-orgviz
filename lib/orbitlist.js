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

// OrbitList: units on the left, roles on the right, hierarchy as orbits at the
// outer sides, subjects as relations between units and roles. Uses orgviz.js.

var OrbitList = {};

// doc: organisation XML document, svg: svg element to render into, subjects:
// element for the filter area and the subject lines, filter and line: their
// templates (see OrgViz.layout and OrgViz.subject_lines)
OrbitList.render = (doc,svg,subjects,filter,line,debug) => {
  const gw = new OrgViz.GraphWorker(doc, { opacity: 1.0, y: 0, x: 0, shortid: '' });
  gw.rank_long();
  if (debug) { console.info(gw.debug()); }

  // rectangle width, x width, y positions {{{
  const textgap = 3;
  const bogerl  = 10;
  const posx    = {};
  const xgap    = 5;
  const ygap    = 5;
  const usergap = 20;
  const lineheight = OrgViz.measure.height('Text') + textgap;
  const subjectsymbolwidth = 5;
  let unity = ygap;
  let roley = ygap;
  let maxtextunitwidth = 0;
  let maxtextrolewidth = 0;
  let maxheight = 0;

  const count = OrgViz.shortids(gw);
  gw.nodes.forEach((n) => {
    if (n.type == 'unit') {
      n.y = unity;
      unity += lineheight + ygap;
      if (maxtextunitwidth < n.twidth) { maxtextunitwidth = n.twidth; }
    } else if (n.type == 'role') {
      n.y = roley;
      roley += lineheight + ygap;
      if (maxtextrolewidth < n.twidth) { maxtextrolewidth = n.twidth; }
    }
    if (n.numsubjects > 0 && gw.maxsubjects > 0) {
      n.opacity = n.numsubjects * (n.opacity / gw.maxsubjects);
    } else {
      n.opacity = 0;
    }
  });
  const connectgap = (count.units + count.roles) * 5;
  maxtextunitwidth += 2 * textgap + subjectsymbolwidth;
  maxtextrolewidth += 2 * textgap + subjectsymbolwidth;
  // }}}

  const s = new OrgViz.SVG($(svg)[0]);

  // orbits {{{
  const orbits = OrgViz.orbits(gw, (n) => n.y);
  let locount = 1, rocount = 1;
  orbits.forEach((o) => {
    if (o.dist == 1) {
      o.gap = xgap;
    } else if (o.type == 'unit') {
      locount += 1;
      o.gap = locount * xgap;
    } else if (o.type == 'role') {
      rocount += 1;
      o.gap = rocount * xgap;
    }
  });
  posx.unit = xgap + locount * xgap + bogerl;
  posx.role = xgap + locount * xgap + bogerl + maxtextunitwidth + connectgap + maxtextrolewidth;

  orbits.forEach((o) => {
    s.add_rectorbit(posx[o.type], o.a1, posx[o.type], o.a2, o.gap, lineheight, o.type == 'unit' ? 'left' : 'right', bogerl, { 'class': o.type + ' connect f' + o.from + ' t' + o.to, id: o.id });
  });
  posx.role = posx.role - maxtextrolewidth;
  // }}}

  // relations {{{
  OrgViz.relations(gw, (r) => [posx.unit + maxtextunitwidth, r.unit.y + 0.5 * lineheight, posx.role, r.role.y + 0.5 * lineheight]).forEach((ui) => {
    const bpointx = (ui.x1 + ui.x2) * 0.5;
    s.add_path(`M ${ui.x1} ${ui.y1} H ${ui.x1+10} C ${bpointx+10} ${ui.y1} ${bpointx-10} ${ui.y2} ${ui.x2-10} ${ui.y2} H ${ui.x2}`, { 'class': 'relation ' + ui.classes.join(' '), 'stroke-width': ui.width });
  }); // }}}

  // units and roles {{{
  gw.nodes.forEach((n) => {
    n.x = posx[n.type];
    const textposy = n.y + lineheight - Math.floor(textgap / 2) - lineheight * 0.2;
    s.add_group(n.shortid, { 'class': n.type }, () => {
      const twidth = n.type == 'unit' ? maxtextunitwidth : maxtextrolewidth;
      // white rectangle, so that the relations do not flicker when the mouse is between the nodes
      s.add_rectangle(n.x, n.y - Math.floor(ygap / 2), 1, twidth, lineheight + ygap, 'plainwhite');
      s.add_rectangle(n.x, n.y, n.opacity, twidth, lineheight, n.type);
      if (maxheight < n.y + lineheight + ygap) { maxheight = n.y + lineheight + ygap; }
      let tgap = textgap;
      if (n.type == 'unit') {
        s.add_subject(n.x + twidth, n.y, n.numsubjects, 'subjecticon', 'number', 'normal', 'special inactive');
      } else if (n.type == 'role') {
        s.add_subject(n.x, n.y, n.numsubjects, 'subjecticon', 'number', 'normal', 'special inactive');
        tgap = textgap + subjectsymbolwidth;
      }
      s.add_text(n.x + tgap, textposy, { cls: 'btext' }, n.id);
      s.add_text(n.x + tgap, textposy, { cls: 'labeltext', id: n.shortid + '_text' }, n.id);
    });
  }); // }}}
  const maxwidth = posx.role + maxtextrolewidth + rocount * xgap + bogerl + usergap;

  if (debug) {
    console.info('Orbits: ' + orbits.length + ', Nodes: ' + gw.nodes.length + ', Roles: ' + count.roles + ', OUs: ' + count.units + ', Users: ' + gw.subjects.length);
  }

  $(svg).add(subjects).removeClass('orbitflower').addClass('orbitlist');
  OrgViz.layout(s.dump(maxwidth, maxheight), subjects, filter, OrgViz.subject_lines(gw, line));
};
