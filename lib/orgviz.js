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

// Common parts of OrbitList and OrbitFlower: reading an organisation file into
// a graph (GraphWorker), building SVG, the subject column, the layout and the
// interactions. Depends on jquery and uidash_util.js.

var OrgViz = {};

OrgViz.NS = 'http://cpee.org/ns/organisation/1.0';
OrgViz.SVGNS = 'http://www.w3.org/2000/svg';

// text metrics, bold 10pt Helvetica (as prawn measured it in the ruby version)
OrgViz.measure = (() => { // {{{
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.font = 'bold 10px Helvetica, Arial, sans-serif';
  return {
    width: (str) => ctx.measureText(str).width,
    height: (str) => 11.9
  };
})(); // }}}

OrgViz.Node = class { // {{{
  constructor(id,type,opts) {
    this.id = id;
    this.type = type;
    this.rank = 0;
    this.parents = [];
    this.group = 0;
    this.numsubjects = 0;
    this.subjects = [];
    this.twidth = OrgViz.measure.width(id);
    this.theight = OrgViz.measure.height(id);
    Object.assign(this,opts);
  }
}; // }}}

OrgViz.Relation = class { // {{{
  constructor(unit,role) {
    this.unit = unit;
    this.role = role;
  }
}; // }}}

OrgViz.Subject = class { // {{{
  constructor(shortid,counter) {
    this.shortid = shortid;
    this.id = 's' + counter;
    this.relations = [];
  }
}; // }}}

OrgViz.GraphWorker = class { // {{{
  // doc: an organisation XML document; nopts: additional attributes for every node
  constructor(doc,nopts) {
    const resolver = (prefix) => prefix == 'o' ? OrgViz.NS : null;
    const find = (xpath,context) => {
      const res = doc.evaluate(xpath, context || doc, resolver, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
      const ret = [];
      for (let i = 0; i < res.snapshotLength; i++) { ret.push(res.snapshotItem(i)); }
      return ret;
    };
    const subjects = find('/o:organisation/o:subjects/o:subject');

    // build node list with string ids referencing parents {{{
    this.nodes = [];
    find('/o:organisation/o:units/o:unit|/o:organisation/o:roles/o:role').forEach((ru) => {
      const type = ru.localName;
      const id = ru.getAttribute('id');
      const node = new OrgViz.Node(id,type,nopts);
      node.numsubjects = subjects.filter((s) => find('o:relation[@' + type + '=' + OrgViz.xpath_literal(id) + ']', s).length > 0).length;
      this.nodes.push(node);
      find('o:parent', ru).forEach((pa) => {
        const pid = pa.textContent;
        find('../*[@id=' + OrgViz.xpath_literal(pid) + ']', ru).forEach(() => {
          node.parents.push([type, pid]);
        });
      });
    }); // }}}

    // subjects {{{
    this.subjects = [];
    subjects.forEach((u,i) => {
      const subject = new OrgViz.Subject(u.getAttribute('id'), i + 1);
      find('o:relation', u).forEach((r) => {
        const unit = this.nodes.find((n) => n.type == 'unit' && n.id == r.getAttribute('unit'));
        const role = this.nodes.find((n) => n.type == 'role' && n.id == r.getAttribute('role'));
        if (unit && !unit.subjects.includes(subject)) { unit.subjects.push(subject); }
        if (role && !role.subjects.includes(subject)) { role.subjects.push(subject); }
        if (unit && role) { subject.relations.push(new OrgViz.Relation(unit,role)); }
      });
      this.subjects.push(subject);
    }); // }}}

    // replace string ids with references to actual parent nodes {{{
    this.maxsubjects = 0;
    this.nodes.forEach((n) => {
      if (this.maxsubjects < n.numsubjects) { this.maxsubjects = n.numsubjects; }
      const tparents = [];
      n.parents.forEach((p) => {
        const tnode = this.nodes.find((no) => no.type == p[0] && no.id == p[1]);
        if (tnode) { tparents.push(tnode); }
      });
      n.parents = tparents;
    }); // }}}

    // calculate paths through graphs {{{
    this.paths = [];
    this.nodes.forEach((n) => {
      this.paths.push([n]);
      this.#calculate_path(this.paths, this.paths[this.paths.length - 1]);
    }); // }}}

    // move nodes of two paths to a list whenever there are common nodes {{{
    // repeat, as after first run, groups may further overlap
    // example [a,b], [c,d], [c,d,a] => [a,b], [c,d,a] => [a,b,c,d]
    let groups = this.#calculate_groups(this.paths);
    let tgroups;
    while (groups.length > (tgroups = this.#calculate_groups(groups)).length) {
      groups = tgroups;
    } // }}}

    // add group ids to nodes {{{
    groups.forEach((g,i) => {
      this.nodes.forEach((n) => {
        if (g.includes(n)) { n.group = i; }
      });
    }); // }}}

    // root candidates {{{
    this.roots = [];
    this.paths.sort((a,b) => (a[0].group - b[0].group) || (b.length - a.length));
    const grouproots = [];
    this.paths.forEach((p) => {
      if (grouproots[p[0].group] === undefined) { grouproots[p[0].group] = p.length; }
      if (grouproots[p[0].group] == p.length) { this.roots.push(p[p.length - 1]); }
    });
    this.roots = this.roots.uniq(); // }}}
  }

  rank_short() { // {{{
    this.paths.forEach((pa) => {
      let ndx = 1;
      if (pa.length == this.paths[0].length) {
        pa.slice().reverse().forEach((e) => {
          if (e.rank > ndx || e.rank == 0) { e.rank = ndx; }
          ndx += 1;
        });
      } else {
        pa.slice().reverse().forEach((e) => {
          if (e.rank == 0) {
            e.rank = ndx;
            ndx += 1;
          } else {
            ndx = e.rank + 1;
          }
        });
      }
    });
    this.#sort_nodes();
  } // }}}

  rank_long() { // {{{
    this.paths.forEach((pa) => {
      let ndx = 1;
      pa.slice().reverse().forEach((e) => {
        if (e.rank == 0) {
          e.rank = ndx;
          ndx += 1;
        } else {
          ndx = e.rank + 1;
        }
      });
    });
    this.#sort_nodes();
  } // }}}

  debug() { // {{{
    let deb = '';
    deb += '---Group => Length: Path' + '-'.repeat(20) + '\n';
    this.paths.forEach((p) => {
      deb += p[0].group + ' => ' + p.length + ': ' + p.map((o) => o.id).join('->') + '\n';
    });
    deb += '---Root Candiadates-----' + '-'.repeat(20) + '\n';
    this.roots.forEach((r) => { deb += r.id + '\n'; });
    deb += '---Rank-----------------' + '-'.repeat(20) + '\n';
    this.nodes.slice().sort((a,b) => a.rank - b.rank).forEach((e) => {
      deb += e.id + ' => ' + e.rank + '\n';
    });
    return deb;
  } // }}}

  #sort_nodes() {
    this.nodes.sort((a,b) => (a.group - b.group) || (a.rank - b.rank));
  }

  #calculate_path(paths,path) { // {{{
    const parents = path[path.length - 1].parents;
    if (parents.length == 0) { return; }
    if (parents.length == 1) {
      if (path.includes(parents[0])) { return; }
      path.push(parents[0]);
      this.#calculate_path(paths,path);
      return;
    }
    const tpath = path.slice();
    parents.forEach((p) => {
      if (tpath.includes(p)) { return; }
      if (p === parents[0]) {
        path.push(p);
        this.#calculate_path(paths,path);
      } else {
        paths.push(tpath.concat([p]));
        this.#calculate_path(paths,paths[paths.length - 1]);
      }
    });
  } // }}}

  #calculate_groups(what) { // {{{
    const groups = [];
    let tpath = [];
    what.forEach((path) => {
      if (path.some((e) => tpath.includes(e))) {
        tpath = tpath.concat(path).uniq();
        groups[groups.length - 1] = tpath;
      } else {
        groups.push(path);
        tpath = path;
      }
    });
    return groups;
  } // }}}
}; // }}}

// an id as xpath string literal, also when it contains both kinds of quotes
OrgViz.xpath_literal = (str) => { // {{{
  if (!str.includes('"')) { return '"' + str + '"'; }
  if (!str.includes("'")) { return "'" + str + "'"; }
  return 'concat("' + str.replace(/"/g, '", \'"\', "') + '")';
}; // }}}

// builds into the svg element (emptied first)
OrgViz.SVG = class { // {{{
  constructor(svg) {
    this.svg = svg;
    this.svg.replaceChildren();
    this.svg.setAttribute('version', '1.1');
    this.defs = this.#el('defs', {}, this.svg);
    this.cur = this.svg;
  }

  #el(name,attrs,parent) {
    const e = document.createElementNS(OrgViz.SVGNS, name);
    Object.entries(attrs).forEach(([k,v]) => {
      if (v !== null && v !== undefined) { e.setAttribute(k, v); }
    });
    (parent || this.cur).appendChild(e);
    return e;
  }

  dump(width,height) {
    this.svg.setAttribute('width', width);
    this.svg.setAttribute('height', height);
    this.svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height); // scales with width and height (zoom)
    return this.svg;
  }

  // everything added inside fn goes into the group
  add_group(nid,attrs,fn) {
    const g = this.#el('g', Object.assign({ id: nid }, attrs));
    const old = this.cur;
    this.cur = g;
    fn();
    this.cur = old;
    return g;
  }
  add_path(d,attrs) {
    return this.#el('path', Object.assign({ d: Array.isArray(d) ? d.join(' ') : d }, attrs || {}));
  }
  add_circle(cx,cy,radius,cls) {
    return this.#el('circle', { 'class': cls, cx: cx, cy: cy, r: radius });
  }
  add_rectangle(lx,ly,opacity,lwidth,lheight,cls) {
    return this.#el('rect', { 'class': cls, 'fill-opacity': opacity, x: lx, y: ly, width: lwidth, height: lheight });
  }
  add_radialGradient(id,color1,color2) {
    const g = this.#el('radialGradient', { id: id, cx: '50%', cy: '50%', r: '70%', fx: '70%', fy: '30%' }, this.defs);
    this.#el('stop', { offset: '0%', 'stop-color': color1, 'stop-opacity': 1 }, g);
    this.#el('stop', { offset: '100%', 'stop-color': color2, 'stop-opacity': 1 }, g);
    return g;
  }
  // content: a string, or a function that adds tspans
  add_text(x,y,opts,content) {
    const t = this.#el('text', { x: x, y: y, transform: opts.transform, 'class': opts.cls, id: opts.id });
    this.#content(t,content);
    return t;
  }
  add_tspan(opts,content) {
    const t = this.#el('tspan', { transform: opts.transform, 'class': opts.cls, dx: opts.dx, dy: opts.dy, x: opts.x, y: opts.y });
    this.#content(t,content);
    return t;
  }
  #content(e,content) {
    if (typeof content == 'function') {
      const old = this.cur;
      this.cur = e;
      content();
      this.cur = old;
    } else {
      e.textContent = String(content).trim();
    }
  }

  add_orbit(center_x,center_y,angle1,angle2,radius,oradius,attrs) { // {{{
    const [x1,y1] = OrgViz.SVG.circle_point(center_x,center_y,radius,angle1);
    const [x2,y2] = OrgViz.SVG.circle_point(center_x,center_y,radius,angle2);

    const bogerl = 10;
    const sect = (bogerl / (2.0 * (radius+oradius) * Math.PI)) * 360;
    const ro = radius + oradius;

    const [ovx1,ovy1] = OrgViz.SVG.circle_point(center_x,center_y,ro-bogerl,angle1);
    const obx1 = center_x + Math.cos(OrgViz.SVG.degrees_to_rad(angle1 - sect)) * ro;
    const oby1 = center_y - Math.sin(OrgViz.SVG.degrees_to_rad(angle1 - sect)) * ro;

    const [ovx2,ovy2] = OrgViz.SVG.circle_point(center_x,center_y,ro-bogerl,angle2);
    const obx2 = center_x + Math.cos(OrgViz.SVG.degrees_to_rad(angle2 + sect)) * ro;
    const oby2 = center_y - Math.sin(OrgViz.SVG.degrees_to_rad(angle2 + sect)) * ro;

    const large = angle1 - angle2 > 180 ? 1 : 0;
    return this.add_path(`M ${x1} ${y1} L ${ovx1} ${ovy1} A ${bogerl} ${bogerl} 0 0 1 ${obx1} ${oby1} A ${ro} ${ro} 0 ${large} 1 ${obx2} ${oby2} A ${bogerl} ${bogerl} 0 0 1 ${ovx2} ${ovy2} L ${x2} ${y2}`, attrs);
  } // }}}

  add_rectorbit(x1,y1,x2,y2,b,height,position,bogerl,attrs) { // {{{
    if (position == 'left') {
      return this.add_path(`M ${x1} ${y1+(height/2)} h ${-b} a ${bogerl} ${bogerl} 0 0 1 ${-bogerl} ${-bogerl} V ${(y2+(height/2))+bogerl} a ${bogerl} ${bogerl} 0 0 1 ${bogerl} ${-bogerl} h ${b}`, attrs);
    } else if (position == 'right') {
      return this.add_path(`M ${x1} ${y1+(height/2)} h ${b} a ${bogerl} ${bogerl} 0 0 0 ${bogerl} ${-bogerl} V ${(y2+(height/2))+bogerl} a ${bogerl} ${bogerl} 0 0 0 ${-bogerl} ${-bogerl} h ${-b}`, attrs);
    }
  } // }}}

  add_subject(x,y,number,clsbody,clsnumber,clsnumbernormal,clsnumberspecial) { // {{{
    const subjectheadradius = 3;
    this.add_subject_icon(x,y-subjectheadradius,clsbody,subjectheadradius);
    this.add_text(x, y+10, { cls: clsbody + ' ' + clsnumber }, () => {
      this.add_tspan({ x: x, y: y+10, cls: clsnumbernormal }, number);
      this.add_tspan({ x: x, y: y+10, cls: clsnumberspecial }, '');
    });
  } // }}}

  add_subject_icon(x,y,cls,headradius) { // {{{
    const scale = headradius / 3;
    const bogerl = (11 + headradius) * scale;
    y += headradius;
    this.add_path(`M ${x} ${y} L ${x+5*scale} ${y+11*scale} A ${bogerl} ${bogerl} 0 0 1 ${x-5*scale} ${y+11*scale} z`, { 'class': cls });
    this.add_circle(x,y,headradius,cls);
    return [x+5*scale, y+bogerl];
  } // }}}

  static circle_line_from(cx,cy,r,angle) {
    return ['M', cx, cy, 'L'].concat(OrgViz.SVG.circle_point(cx,cy,r,angle));
  }
  static circle_point(cx,cy,r,angle) {
    return [cx + r * Math.cos(OrgViz.SVG.degrees_to_rad(angle)), cy - r * Math.sin(OrgViz.SVG.degrees_to_rad(angle))];
  }
  static degrees_to_rad(d) {
    return d * Math.PI / 180;
  }
}; // }}}

// short ids u1, u2, ... and r1, r2, ... in the order of the nodes
OrgViz.shortids = (gw) => { // {{{
  let unodes = 0, rnodes = 0;
  gw.nodes.forEach((n) => {
    if (n.type == 'unit') { n.shortid = 'u' + (++unodes); }
    else if (n.type == 'role') { n.shortid = 'r' + (++rnodes); }
  });
  return { units: unodes, roles: rnodes };
}; // }}}

// one orbit for each node-parent connection, sorted by the distance of the two
// nodes in the node list. pos(node) gives the position along the axis (y or
// angle), a1 is the larger, a2 the smaller one.
OrgViz.orbits = (gw,pos) => { // {{{
  const orbits = [];
  let oid = 0;
  gw.nodes.forEach((n) => {
    n.parents.forEach((p) => {
      const [a1,a2] = [pos(n), pos(p)].sort((a,b) => b - a);
      oid += 1;
      orbits.push({
        dist: Math.abs(gw.nodes.indexOf(p) - gw.nodes.indexOf(n)),
        a1: a1, a2: a2,
        type: n.type,
        gap: null,
        id: 'o' + oid,
        from: p.shortid,
        to: n.shortid
      });
    });
  });
  return orbits.sort((a,b) => a.dist - b.dist);
}; // }}}

// one entry for every unit-role combination that subjects have, with the ids of
// these subjects (classes) and a stroke width according to their number.
// coords(relation) gives [x1,y1,x2,y2].
OrgViz.relations = (gw,coords) => { // {{{
  const intensity = {};
  let max = 0;
  OrgViz.sorted_subjects(gw).forEach((u) => {
    u.relations.forEach((r) => {
      const key = r.unit.shortid + '--' + r.role.shortid;
      if (!intensity[key]) {
        const [x1,y1,x2,y2] = coords(r);
        intensity[key] = { count: 0, classes: [r.unit.shortid, r.role.shortid], x1: x1, y1: y1, x2: x2, y2: y2 };
      }
      intensity[key].count += 1;
      intensity[key].classes.push(u.id);
      if (intensity[key].count > max) { max = intensity[key].count; }
    });
  });
  return Object.values(intensity).map((ui) => {
    ui.width = 2.9 / max * ui.count + 0.5;
    return ui;
  });
}; // }}}

OrgViz.sorted_subjects = (gw) => {
  return gw.subjects.slice().sort((a,b) => a.shortid < b.shortid ? -1 : (a.shortid > b.shortid ? 1 : 0));
};

// the elements in a template (element or jQuery), copied
OrgViz.template = (t) => $(document.importNode($(t)[0].content, true)).children();

// the lines of the subject column, from the template of a line: it gets the
// class subject and the id, .name the name, [data-subject] the name
OrgViz.subject_lines = (gw,template) => { // {{{
  const proto = OrgViz.template(template).first();
  return OrgViz.sorted_subjects(gw).map((u) => {
    const line = proto.clone().addClass('subject').attr('id', u.id);
    line.find('.name').text(u.shortid);
    line.find('[data-subject]').attr('data-subject', u.shortid);
    return line;
  });
}; // }}}

// svg: the rendered graph, subjects: the element that gets the filter area
// (from its template) and the subject lines
OrgViz.layout = (svg,subjects,filter,lines) => { // {{{
  const area = OrgViz.template(filter);
  const none = area.find('.criterion.none').detach();
  const criterion = area.find('.criterion').detach();
  $(subjects).empty().append(area, lines);
  OrgViz.interaction(svg, subjects, none, criterion);
}; // }}}

// highlighting relations, orbits, subjects and filtering subjects in the svg
// and the subjects element. none and criterion: shown in .criteria of the
// filter area without filter, and per filter criterion. {{{
OrgViz.interaction = (svg,subjects,none,criterion) => {
  const root = $(svg).add(subjects);

  const q = (sel) => $(sel, root);
  const toggle = (things,cls) => { $(things).each((_,d) => { $(d).toggleClass(cls); }); };
  const changetspans = (tspans,t1,t2) => {
    $(tspans).each((_,d) => { d.textContent = (d.textContent == String(t1) ? t2 : t1); });
  };
  const classes = (e) => ($(e).attr('class') || '').split(/\s+/);
  const subject_ids = (e) => classes(e).filter((c) => /^s\d+$/.test(c));
  const global_toggle = () => {
    toggle(q('.relation'),'inactive');
    toggle(q('.subjecticon.number tspan'),'inactive');
    toggle(q('.connect'),'inactive');
  };

  const s_relationstoggle = (nid) => { // {{{
    global_toggle();
    const togglers = new Set();
    const tspans = new Set();
    const units = new Set();
    const roles = new Set();
    q('.relation.' + nid.id).each((_,b) => {
      const u = classes(b).find((c) => /^u\d+$/.test(c));
      const r = classes(b).find((c) => /^r\d+$/.test(c));
      togglers.add(b);
      q('#' + r + ' .subjecticon, #' + u + ' .subjecticon, #' + r + ' .role, #' + u + ' .unit').each((_,e) => { togglers.add(e); });
      q('#' + r + ' .subjecticon.number tspan.special, #' + u + ' .subjecticon.number tspan.special').each((_,e) => { tspans.add(e); });
      units.add(u);
      roles.add(r);
    });
    [units,roles].forEach((list) => {
      list.forEach((b) => {
        list.forEach((d) => { q('.connect.f' + b + '.t' + d).toggleClass('highlight'); });
      });
    });
    changetspans([...tspans],'1','');
    toggle([...togglers],'highlight');
    toggle($(nid).find('.subjecticon'),'highlight');
  }; // }}}

  // the subject list shows the subjects of all filter criteria, the filter
  // line shows the criteria, each can be removed {{{
  const update_list = () => {
    let visible = null;
    criteria.forEach((c) => {
      const s = subjects_of(c.id);
      visible = visible ? visible.filter((x) => s.includes(x)) : s;
    });
    q('.subject').each((_,d) => { $(d).toggleClass('hidden', visible !== null && !visible.includes(d.id)); });
    q('.activefilter').removeClass('activefilter');
    if (criteria[0]) { q('#' + criteria[0].id + '_text').addClass('activefilter'); } // only the first is shown in the graph
    $(subjects).toggleClass('filtered', criteria.length > 0); // subjects stay black
    const box = q('.criteria').empty();
    if (criteria.length == 0) { box.append(none.clone()); }
    criteria.forEach((c) => {
      const item = criterion.clone();
      item.find('.name').text(q('#' + c.id + '_text').text());
      item.find('.reset').attr('data-id', c.id);
      box.append(item);
    });
  }; // }}}

  const ur_relationstoggle = (nid) => { // {{{
    global_toggle();
    const isrole = $(nid).hasClass('role');
    let subjects = [];
    q('.relation.' + nid.id).each((_,b) => {
      $(b).toggleClass(isrole ? 'role' : 'unit');
      const res = subject_ids(b);
      subjects = subjects.concat(res);
      const target = classes(b).find((c) => (isrole ? /^u\d+$/ : /^r\d+$/).test(c));
      changetspans(q('#' + target + ' .subjecticon.number tspan.special'),res.length,'');
    });
    subjects = subjects.uniq();
    subjects.forEach((s) => { q('#' + s).toggleClass(isrole ? 'highlightrole' : 'highlightunit'); });
    changetspans(q('#' + nid.id + ' .subjecticon.number tspan.special'),q('#' + nid.id + ' .subjecticon.number tspan.normal').text(),'');
    if (isrole) {
      // roles connected by an orbit (parents and children): the number of
      // subjects they share (their relation lines stay as they are)
      connected_of(nid.id).forEach((r) => {
        const shared = subjects_of(r).filter((s) => subjects.includes(s)).length;
        if (shared > 0) { changetspans(q('#' + r + ' .subjecticon.number tspan.special'),shared,''); }
      });
    }
    // orbits to parents and children
    q('.connect.f' + nid.id + ', .connect.t' + nid.id).toggleClass('highlight');
  }; // }}}

  const subjects_of = (id) => {
    let s = [];
    q('.relation.' + id).each((_,b) => { s = s.concat(subject_ids(b)); });
    return s.uniq();
  };
  // units or roles connected by an orbit (parents and children)
  const connected_of = (id) => {
    const connected = [];
    q('.connect.f' + id + ', .connect.t' + id).each((_,c) => {
      classes(c).forEach((k) => {
        const m = k.match(/^[ft]([ur]\d+)$/);
        if (m && m[1] != id) { connected.push(m[1]); }
      });
    });
    return connected.uniq();
  };

  // the orbits (sel) whose both ends have some of the subjects
  const live_orbits = (sel,subjects) => {
    return q(sel).filter((_,c) => {
      return classes(c).filter((k) => /^[ft][ur]\d+$/.test(k)).every((k) => subjects_of(k.slice(1)).some((s) => subjects.includes(s)));
    });
  };

  // subfilter for hovering a unit x (or any x while the filter is a role)
  // while the filter p is set: the subjects of both (colored in the list),
  // their relation lines, orbits and numbers. Undone by applying it again, the
  // highlighting of p is undone before. {{{
  const sub_toggle = (p,x) => {
    global_toggle();
    const sp = subjects_of(p.id);
    const inter = subjects_of(x.id).filter((s) => sp.includes(s));
    const isrole = $(x).hasClass('role');
    const counts = {};
    q('.relation.' + p.id + ', .relation.' + x.id).each((_,b) => {
      const ss = subject_ids(b).filter((s) => inter.includes(s));
      if (ss.length == 0) { return; }
      $(b).toggleClass(isrole ? 'role' : 'unit');
      classes(b).filter((c) => /^[ur]\d+$/.test(c)).forEach((n) => { counts[n] = (counts[n] || []).concat(ss); });
    });
    Object.entries(counts).forEach(([n,ss]) => {
      changetspans(q('#' + n + ' .subjecticon.number tspan.special'),ss.uniq().length,'');
    });
    // roles connected to the filtered or the hovered role: their share of the subjects
    connected_of(p.id).concat(connected_of(x.id)).uniq().filter((n) => /^r\d+$/.test(n) && !counts[n] && n != p.id && n != x.id).forEach((n) => {
      const shared = subjects_of(n).filter((s) => inter.includes(s)).length;
      if (shared > 0) { changetspans(q('#' + n + ' .subjecticon.number tspan.special'),shared,''); }
    });
    inter.forEach((s) => { q('#' + s).toggleClass(isrole ? 'subrole' : 'subunit'); }); // colored in the list
    // orbits of the filtered and the hovered one stay
    live_orbits('.connect.f' + p.id + ', .connect.t' + p.id + ', .connect.f' + x.id + ', .connect.t' + x.id, inter).toggleClass('highlight');
  }; // }}}

  // subfilter for hovering a role x while the filter p is a unit (and stays
  // shown): the subjects of both (colored in the list), the orbits of x, and
  // the numbers of x and its connected roles for these subjects. Returns the
  // undo. {{{
  const sub_apply = (p,x) => {
    const sp = subjects_of(p.id);
    const inter = subjects_of(x.id).filter((s) => sp.includes(s));
    const saved = [];
    const number = (n,val) => {
      const t = q('#' + n + ' .subjecticon.number tspan.special')[0];
      if (!t) { return; }
      saved.push([t, t.textContent]);
      t.textContent = val > 0 ? val : '';
    };
    number(x.id, inter.length);
    connected_of(x.id).forEach((n) => { number(n, subjects_of(n).filter((s) => inter.includes(s)).length); });
    const orbits = live_orbits('.connect.f' + x.id + ', .connect.t' + x.id, inter).toggleClass('highlight');
    const colored = $(inter.map((s) => q('#' + s)[0])).toggleClass('subrole'); // colored in the list
    return () => {
      saved.reverse().forEach(([t,text]) => { t.textContent = text; });
      orbits.toggleClass('highlight');
      colored.toggleClass('subrole');
    };
  }; // }}}

  // The toggles undo themselves when applied again. criteria: the filter (up
  // to two units or roles), the highlighting of the first is applied, undone
  // by pinned_undo. With a filter, hovering a unit or role shows the
  // subfilter; hovering a subject (or a unit, see sub_toggle) undoes the
  // highlighting of the filter and redoes it after. active: what hovering
  // applied { el, undo, keep: the filter stays applied }.
  let criteria = [];
  let pinned_undo = null;
  let active = null;

  // only the first criterion is shown in the graph, the second only reduces
  // the subject list
  const apply_criteria = () => { // {{{
    const a = criteria[0];
    if (!a) { return null; }
    ur_relationstoggle(a);
    return () => ur_relationstoggle(a);
  }; // }}}

  const enter_node = (el) => { // {{{
    if (el === criteria[0]) { return; }
    const a = criteria[0];
    if (!a) {
      ur_relationstoggle(el);
      active = { el: el, undo: () => ur_relationstoggle(el), keep: false };
    } else if ($(a).hasClass('unit') && $(el).hasClass('role')) {
      active = { el: el, undo: sub_apply(a,el), keep: true };
    } else {
      pinned_undo();
      sub_toggle(a,el);
      active = { el: el, undo: () => sub_toggle(a,el), keep: false };
    }
  }; // }}}
  const enter_subject = (el) => { // {{{
    if (pinned_undo) { pinned_undo(); }
    s_relationstoggle(el);
    active = { el: el, undo: () => s_relationstoggle(el), keep: false };
  }; // }}}
  const leave = (el) => { // {{{
    if (!active || active.el !== el) { return; }
    active.undo();
    if (!active.keep && criteria.length > 0) { pinned_undo = apply_criteria(); }
    active = null;
  }; // }}}

  // undo everything, set the new criteria, apply them, and hover again
  // whatever the mouse is over (so the graph stays as it is)
  const set_criteria = (list,hovered) => { // {{{
    if (active) {
      active.undo();
      if (active.keep && pinned_undo) { pinned_undo(); }
      active = null;
    } else if (pinned_undo) {
      pinned_undo();
    }
    criteria = list;
    pinned_undo = apply_criteria();
    update_list();
    if (hovered) { enter_node(hovered); }
  }; // }}}

  root.off('.orgviz');
  root.on('mouseenter.orgviz', '.subject', function() { enter_subject(this); });
  root.on('mouseleave.orgviz', '.subject', function() { leave(this); });
  root.on('mouseenter.orgviz', 'g.unit, g.role', function() { enter_node(this); });
  root.on('mouseleave.orgviz', 'g.unit, g.role', function() { leave(this); });
  root.on('click.orgviz', 'g.unit, g.role', function() {
    const el = this;
    if (criteria.includes(el)) {
      set_criteria(criteria.filter((c) => c !== el), el);
    } else if (criteria.length == 0) {
      set_criteria([el], el);
    } else {
      set_criteria([criteria[0], el], el); // the second only reduces the list
    }
  });
  root.on('click.orgviz', '.criteria .reset', function() {
    const id = $(this).attr('data-id');
    set_criteria(criteria.filter((c) => c.id != id), null);
  });
  update_list();
}; // }}}
