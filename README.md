# cpee-orgviz

Visualisations of organisation models (units, roles, and the subjects that
hold them) as an interactive SVG graph plus a list of subjects.

Two layouts are available as separate libraries that share their common parts:

* **OrbitFlower** (`lib/orbitflower.js`): units and roles on a circle, their
  hierarchy as orbits outside the circle, subjects as relations through the
  circle.
* **OrbitList** (`lib/orbitlist.js`): units and roles in a row, their hierarchy
  as orbits above and below.

`index.html` has the capability to display and edit OrBAC or AW-RBAC files.
For example, served at `https://localhost/orgviz/`:

```
https://localhost/orgviz/?model=examples/organisation_informatik.xml&view=list
```

`model` is the URL of the organisation file (saving sends a PUT to it; if the location does not support that, changes are
kept in the page and a Download tab appears), `view`
is `flower` (default) or `list`, and `debug` logs the computed graph.

If the location of the model sends change notifications as server-sent events
(an `EventSource` on its url, as
[cpee-dstore](https://github.com/etm/cpee-dstore) offers), changes made
elsewhere are loaded: without local changes at once, with unsaved details or
changes only kept locally a bubble asks whether to load them. If the model is
deleted, the page is blanked and the browser tab closes (browsers only allow
that for tabs opened by a script, otherwise a bubble says that it was
deleted).

## Dependencies

* [jQuery](https://jquery.com)
* `uidash_util.js` (for `uidash_parse_xml` and `Array.prototype.uniq`)
* `uidash.css` (optional, for the icons in the subject list: `uidash-icon-user`,
  `uidash-icon-edit`, `uidash-icon-delete`)
* `lib/orgviz.js` and `lib/orgviz.css`, the common parts

## Usage

Include the dependencies, `orgviz.js`, and one or both layouts:

```html
<script src="/js_libs/jquery.min.js"></script>
<script src="/js_libs/uidash_util.js"></script>
<link rel="stylesheet" href="/js_libs/uidash.css"/>

<script src="lib/orgviz.js"></script>
<script src="lib/orbitflower.js"></script>
<script src="lib/orbitlist.js"></script>
<link rel="stylesheet" href="lib/orgviz.css"/>
```

Provide an `svg` element (gets the graph), an element for the filter area and
the subject list, and two templates: the filter area, and one line of the
subject list. All texts are in the templates:

```html
<svg xmlns="http://www.w3.org/2000/svg"></svg>
<div class="subjects"></div>

<template id="graphfilter">
  <div class="graphfilter">
    <span class="label">Filter:</span>
    <span class="criteria">
      <i class="criterion none">none</i>
      <span class="criterion"><span class="name"></span> <i class="uidash-icon-delete reset" title="remove from filter"></i></span>
    </span>
  </div>
</template>
<template id="subjectline">
  <table><tbody><tr>
    <td><i class="uidash-icon-user subjecticon"></i></td>
    <td class="labeltext"><i class="uidash-icon-edit edit" title="edit" data-subject=""></i> <span class="name"></span></td>
  </tr></tbody></table>
</template>
```

Load an organisation file and render it:

```js
$.ajax({ url: 'examples/organisation.xml', dataType: 'text' }).then((text) => {
  const doc = uidash_parse_xml(text);
  // or OrbitList.render(…)
  OrbitFlower.render(doc, $('svg'), $('.subjects'), $('template#graphfilter'), $('template#subjectline'));
});
```

`render(doc, svg, subjects, filter, line, debug)`:

* `doc`: the organisation as XML document
  (namespace `http://cpee.org/ns/organisation/1.0`).
* `svg`: the `svg` element (or jQuery object) the graph is drawn into; its
  contents are replaced.
* `subjects`: the element (or jQuery object) that gets the filter area and the
  subject lines; its contents are replaced. While a filter is set it has the
  class `filtered`.
* `filter`: the template of the filter area. Its `.criteria` shows the current
  filter: the `.criterion.none` in it while there is none, otherwise a copy of
  the other `.criterion` per criterion, with the name in `.name`; clicking its
  `.reset` removes the criterion.
* `line`: the template of a subject line. Its first element gets the class
  `subject` and the subject's id, `.name` gets the name, and every
  `[data-subject]` the name as value (e.g. for an edit icon).
* `svg` and `subjects` get the class `orbitflower` or `orbitlist`, which scopes
  the CSS.
* `debug` (optional): if true, the computed graph is logged to the console.

Calling `render` again (e.g. with a changed document, or the other layout)
replaces the previous output.

The `svg` gets its size as `width`, `height` and `viewBox`; to zoom, multiply
`width` and `height` (the `viewBox` stays the original size).

Text is measured with a canvas, so render after the fonts have loaded
(e.g. `await document.fonts.load('1em uidash-icons')`) for icons and names to
appear together.

## Input format

```xml
<organisation xmlns="http://cpee.org/ns/organisation/1.0">
  <units>
    <unit id="WebBank"><permissions/></unit>
    <unit id="Marketing"><parent>WebBank</parent><permissions/></unit>
  </units>
  <roles>
    <role id="Manager"><permissions/></role>
    <role id="Assistant"><parent>Manager</parent><permissions/></role>
  </roles>
  <subjects>
    <subject id="Jones">
      <relation unit="Marketing" role="Manager"/>
    </subject>
  </subjects>
</organisation>
```

Units and roles may have several parents. Example files are in `examples/`.

## Interaction

* **Hover** a unit, role or subject: its relations, the subjects involved, and
  the number of subjects per connected unit or role are highlighted. For a role,
  also the roles connected by an orbit show how many subjects they share.
* **Click** a unit or role: it becomes the filter, the subject list shows only
  its subjects, and the highlighting stays.
* While a filter is set, **hover** another unit or role to see the subjects both
  have in common (coloured in the list, with the numbers in the graph).
* A **second click** adds a second criterion that only reduces the subject list.
* Each criterion in the filter line can be removed with its delete icon.
* The edit icon in front of a subject carries the subject's id in
  `data-subject`; bind a click handler to it to open an editor, e.g.

  ```js
  $('.subjects').on('click', 'i[data-subject]', function() { … });
  ```
