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

// OrbitFlower: units and roles on a circle, hierarchy as orbits outside the
// circle, subjects as relations through the circle. Uses orgviz.js.

var OrbitFlower = {};

// doc: organisation XML document, svg: svg element to render into, subjects:
// element for the filter area and the subject lines, filter and line: their
// templates (see OrgViz.layout and OrgViz.subject_lines)
OrbitFlower.render = (doc,svg,subjects,filter,line,debug) => {
  const gw = new OrgViz.GraphWorker(doc, { radius: 8, angle: 0, text_x: 0, text_y: 0, text_cls: null, shortid: '' });
  gw.rank_long();
  if (debug) { console.info(gw.debug()); }

  // circumference of the circle, position of the nodes {{{
  const textgap = 3;
  const maxradius = 25.0;
  const orbitgap = 5;
  const nodegap = 10;
  const lineheight = OrgViz.measure.height('Text') + textgap;
  let circumference = 0;
  let maxnoderadius = 0;
  let maxwidth = 0;
  let maxheight = 0;

  // maximum unit and role size and thus the necessary circumference of the circle
  OrgViz.shortids(gw);
  gw.nodes.forEach((n) => {
    if (n.numsubjects > 0 && gw.maxsubjects > 0) {
      n.radius = n.radius + n.numsubjects * (maxradius / gw.maxsubjects);
    }
    circumference += (n.radius * 2) + nodegap;
    if (maxnoderadius < n.radius) { maxnoderadius = n.radius; }
  });
  const radius = circumference / 2 / Math.PI;

  // angles for the units and roles
  let asum = 0;
  gw.nodes.forEach((n) => {
    const nodediameter = n.radius * 2 + nodegap;
    const half_share_of_circle = (360 * (nodediameter / (circumference / 100.0) / 100.0)) / 2;
    n.angle = asum + half_share_of_circle;
    asum = n.angle + half_share_of_circle;
  });
  // }}}

  // orbits and their maximum extent {{{
  const orbits = OrgViz.orbits(gw, (n) => n.angle);
  let ucount = 2, rcount = 2;
  orbits.forEach((o) => {
    if (o.dist == 1) {
      o.gap = maxnoderadius + orbitgap;
    } else if (o.dist > 1 && o.type == 'unit') {
      o.gap = maxnoderadius + ucount * orbitgap;
      ucount += 1;
    } else if (o.dist > 1 && o.type == 'role') {
      o.gap = maxnoderadius + rcount * orbitgap;
      rcount += 1;
    }
  });

  // default center according to maximum orbit
  let center_x = radius + maxnoderadius + Math.max(rcount * orbitgap, ucount * orbitgap);
  let center_y = radius + maxnoderadius + Math.max(rcount * orbitgap, ucount * orbitgap);
  // }}}

  // text positions {{{
  let shiftx = 0, shifty = 0;
  gw.nodes.forEach((n) => {
    [n.text_x, n.text_y] = OrgViz.SVG.circle_point(center_x, center_y, radius + n.radius, n.angle);
    if (n.angle >= 0 && n.angle < 45) {
      n.text_cls = 'right'; n.text_x += textgap; n.text_y += textgap;
    } else if (n.angle >= 45 && n.angle < 90) {
      n.text_cls = 'right'; n.text_x += textgap; n.text_y -= textgap;
    } else if (n.angle >= 90 && n.angle < 135) {
      n.text_cls = 'left'; n.text_x -= textgap; n.text_y -= textgap;
    } else if (n.angle >= 135 && n.angle < 180) {
      n.text_cls = 'left'; n.text_x -= textgap; n.text_y += textgap;
    } else if (n.angle >= 180 && n.angle < 225) {
      n.text_cls = 'left'; n.text_x -= textgap; n.text_y += n.theight / 2;
    } else if (n.angle >= 225 && n.angle < 270) {
      n.text_cls = 'left'; n.text_x -= textgap; n.text_y += n.theight;
    } else if (n.angle >= 270 && n.angle < 315) {
      n.text_cls = 'right'; n.text_x += textgap; n.text_y += n.theight;
    } else if (n.angle >= 315 && n.angle < 360) {
      n.text_cls = 'right'; n.text_x += textgap; n.text_y += n.theight / 2;
    }

    // shift center if text is not visible
    if ((n.text_x - n.twidth) < orbitgap && (orbitgap - (n.text_x - n.twidth)) > shiftx) {
      shiftx = orbitgap - (n.text_x - n.twidth);
    }
    if ((n.text_y - n.theight) < orbitgap && (orbitgap - (n.text_y - n.theight)) > shifty) {
      shiftx = orbitgap - (n.text_y - n.theight); // sic, as in the ruby version
    }
  });

  // adjust text positions and center with necessary shift
  gw.nodes.forEach((n) => {
    n.text_x += shiftx;
    n.text_y += shifty;
    if (maxwidth < n.text_x + n.twidth) { maxwidth = n.text_x + n.twidth; }
  });
  center_x += shiftx;
  center_y += shifty;

  // first and third quarter of the circle
  let last_y = center_y + lineheight;
  let last_y_height = lineheight;
  gw.nodes.forEach((n) => {
    if (n.angle >= 0 && n.angle < 90) {
      if (n.text_y > last_y - last_y_height - textgap) {
        n.text_y = last_y - last_y_height - textgap;
      }
    }
    if (n.angle >= 180 && n.angle < 270) {
      if (n.text_y - n.theight - textgap < last_y) {
        n.text_y = last_y + textgap;
      }
    }
    last_y = n.text_y;
    last_y_height = n.theight;
  });

  // second and fourth quarter of the circle, in reverse to ensure that last is correct
  last_y = center_y - lineheight;
  last_y_height = lineheight;
  gw.nodes.slice().reverse().forEach((n) => {
    if ((n.angle >= 270 && n.angle < 360) || n.angle == 0) {
      if (n.text_y - n.theight - textgap < last_y) {
        n.text_y = last_y + textgap;
      }
    }
    if (n.angle >= 90 && n.angle < 180) {
      if (n.text_y > last_y - last_y_height - textgap) {
        n.text_y = last_y - last_y_height - textgap;
      }
    }
    last_y = n.text_y;
    last_y_height = n.theight;
  });
  // }}}

  const s = new OrgViz.SVG($(svg)[0]);

  // orbits {{{
  orbits.forEach((o) => {
    const [mx,my] = OrgViz.SVG.circle_point(center_x, center_y, radius + o.gap, 0);
    if (maxwidth < mx) { maxwidth = mx; }
    s.add_orbit(center_x, center_y, o.a1, o.a2, radius, o.gap, { 'class': o.type + ' connect f' + o.from + ' t' + o.to, id: o.id });
    if (maxheight < my + radius + o.gap + 2 * orbitgap) { maxheight = my + radius + o.gap + 2 * orbitgap; }
  }); // }}}

  // relations {{{
  OrgViz.relations(gw, (r) => OrgViz.SVG.circle_point(center_x, center_y, radius, r.unit.angle).concat(OrgViz.SVG.circle_point(center_x, center_y, radius, r.role.angle))).forEach((ui) => {
    s.add_path(`M ${ui.x1} ${ui.y1} Q ${center_x} ${center_y} ${ui.x2} ${ui.y2}`, { 'class': 'relation ' + ui.classes.join(' '), 'stroke-width': ui.width });
  }); // }}}

  // units and roles {{{
  gw.nodes.forEach((n) => {
    const [x,y] = OrgViz.SVG.circle_point(center_x, center_y, radius, n.angle);
    s.add_group(n.shortid, { 'class': n.type }, () => {
      s.add_circle(x, y, n.radius, n.type);
      s.add_text(x, y, { cls: 'subjecticon number' }, () => {
        if (maxheight < y + n.theight * 0.2) { maxheight = y + n.theight * 0.2; }
        s.add_tspan({ x: x, y: y + n.theight * 0.2, cls: 'normal' }, n.numsubjects);
        s.add_tspan({ x: x, y: y + n.theight * 0.2, cls: 'special inactive' }, '');
      });
    });
    s.add_text(n.text_x, n.text_y, { cls: n.text_cls + ' btext' }, n.id);
    s.add_text(n.text_x, n.text_y, { cls: n.text_cls + ' labeltext', id: n.shortid + '_text' }, n.id);
    if (maxheight < n.text_y) { maxheight = n.text_y; }
    if (maxheight < y + n.radius) { maxheight = y + n.radius; }
  }); // }}}

  $(svg).add(subjects).removeClass('orbitlist').addClass('orbitflower');
  OrgViz.layout(s.dump(maxwidth, maxheight), subjects, filter, OrgViz.subject_lines(gw, line));
};
