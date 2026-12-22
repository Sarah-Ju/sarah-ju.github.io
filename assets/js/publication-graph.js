(function () {
  "use strict";

  var dataElement = document.getElementById("publication-graph-data");
  if (!dataElement) {
    return;
  }

  var publications;
  try {
    publications = JSON.parse(dataElement.textContent);
  } catch (error) {
    document.getElementById("publication-count").textContent =
      "The publication graph data could not be read.";
    console.error("Unable to parse publication graph data.", error);
    return;
  }

  if (!Array.isArray(publications)) {
    document.getElementById("publication-count").textContent =
      "The publication graph data has an invalid format.";
    return;
  }

  var locationDataElement = document.getElementById("collaboration-location-data");
  var locationRecords;
  try {
    locationRecords = JSON.parse(locationDataElement.textContent);
  } catch (error) {
    locationRecords = [];
    document.getElementById("collaboration-map-count").textContent =
      "The collaboration location data could not be read.";
    console.error("Unable to parse collaboration location data.", error);
  }
  if (!Array.isArray(locationRecords)) {
    locationRecords = [];
    document.getElementById("collaboration-map-count").textContent =
      "The collaboration location data has an invalid format.";
  }

  var categoryFilter = document.getElementById("publication-category");
  var yearFilter = document.getElementById("publication-year");
  var countLabel = document.getElementById("publication-count");
  var topicDetails = document.getElementById("topic-details");
  var authorDetails = document.getElementById("author-details");
  var collaborationMap = document.getElementById("collaboration-europe-map");
  var collaborationMapCount = document.getElementById("collaboration-map-count");
  var collaborationMapDetails = document.getElementById("collaboration-map-details");
  var collaborationLocationIndex = document.getElementById("collaboration-location-index");
  var authorSearch = document.getElementById("author-search");
  var authorSearchStatus = document.getElementById("author-search-status");
  var authorNames = document.getElementById("author-names");
  var coauthorsSvg = document.getElementById("coauthors-graph");
  var topicPalette = [
    "#176b78", "#bf6b2e", "#5b7f3b", "#805b91", "#a3455c",
    "#3975a8", "#a38320", "#507d73", "#775d43", "#6f779e"
  ];
  var affiliationPalette = [
    "#176b78", "#bf6b2e", "#5b7f3b", "#805b91", "#a3455c",
    "#3975a8", "#a38320", "#507d73", "#775d43", "#6f779e"
  ];
  var selectedTopic = "";
  var selectedMapLocation = "";
  var selectedAuthor = "";
  var selectedLink = null;
  var collaborationMapNodes = new Map();
  var coauthorView = { x: 0, y: 0, width: 1000, height: 700 };
  var coauthorNetwork = null;
  var coauthorPointer = null;

  function makeElement(tag, className, text) {
    var element = document.createElement(tag);
    if (className) {
      element.className = className;
    }
    if (text !== undefined) {
      element.textContent = text;
    }
    return element;
  }

  function addSelectOptions(select, values) {
    values.forEach(function (value) {
      var option = makeElement("option", "", value);
      option.value = value;
      select.appendChild(option);
    });
  }

  var categories = Array.from(new Set(publications.map(function (work) {
    return work.category;
  }))).sort();
  var years = Array.from(new Set(publications.map(function (work) {
    return String(work.year);
  }))).sort().reverse();
  addSelectOptions(categoryFilter, categories);
  addSelectOptions(yearFilter, years);

  function getVisiblePublications() {
    return publications.filter(function (work) {
      return (!categoryFilter.value || work.category === categoryFilter.value) &&
        (!yearFilter.value || String(work.year) === yearFilter.value);
    });
  }

  function clearSvg(svg, width, height, label) {
    while (svg.firstChild) {
      svg.removeChild(svg.firstChild);
    }
    svg.setAttribute("viewBox", "0 0 " + width + " " + height);
    svg.setAttribute("aria-label", label);
  }

  function svgElement(tag, attributes, text) {
    var element = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.keys(attributes || {}).forEach(function (key) {
      element.setAttribute(key, attributes[key]);
    });
    if (text !== undefined) {
      element.textContent = text;
    }
    return element;
  }

  function activateOnKeyboard(element, action) {
    element.addEventListener("click", action);
    element.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        action();
      }
    });
  }

  function addPublicationLink(parent, work, label) {
    var href = work.page_url || work.url;
    if (!href) {
      parent.appendChild(makeElement("span", "", label || work.title));
      return;
    }
    var link = makeElement("a", "", label || work.title);
    link.href = href;
    parent.appendChild(link);
  }

  function showPublication(work) {
    topicDetails.replaceChildren();
    topicDetails.appendChild(makeElement("h3", "", work.title));
    topicDetails.appendChild(makeElement(
      "p", "", work.year + " · " + work.category + " · " + work.venue
    ));
    topicDetails.appendChild(makeElement("p", "", "Co-authors: " + work.authors.join(", ")));

    var topics = makeElement("p", "", "Topics: " + work.topics.join(", "));
    topicDetails.appendChild(topics);

    if (work.note) {
      topicDetails.appendChild(makeElement("p", "publication-note", work.note));
    }

    var affiliationList = makeElement("ul");
    work.authors.forEach(function (author) {
      var affiliation = (work.author_affiliations || {})[author] || "Not verified";
      affiliationList.appendChild(makeElement("li", "", author + " — " + affiliation));
    });
    topicDetails.appendChild(affiliationList);

    var links = makeElement("p");
    if (work.page_url) {
      addPublicationLink(links, { page_url: work.page_url }, "Publication details");
    }
    if (work.url) {
      if (work.page_url) {
        links.appendChild(document.createTextNode(" · "));
      }
      addPublicationLink(links, { url: work.url }, "Source");
    }
    if (links.childNodes.length) {
      topicDetails.appendChild(links);
    }
  }

  function showTopic(topic, works) {
    topicDetails.replaceChildren();
    topicDetails.appendChild(makeElement("h3", "", topic));
    topicDetails.appendChild(makeElement(
      "p", "", works.length + (works.length === 1 ? " publication" : " publications")
    ));
    var list = makeElement("ul");
    works.forEach(function (work) {
      var item = makeElement("li");
      addPublicationLink(item, work);
      item.appendChild(document.createTextNode(
        " — " + work.year + ", " + work.venue + " (" + work.category + ")"
      ));
      list.appendChild(item);
    });
    topicDetails.appendChild(list);
  }

  function getAffiliationLocations(affiliation) {
    var normalizedAffiliation = affiliation.toLocaleLowerCase();
    return locationRecords.filter(function (location) {
      var matches = (location.match_any || []).some(function (term) {
        return normalizedAffiliation.indexOf(term.toLocaleLowerCase()) !== -1;
      });
      var excluded = (location.exclude_if || []).some(function (term) {
        return normalizedAffiliation.indexOf(term.toLocaleLowerCase()) !== -1;
      });
      return matches && !excluded;
    });
  }

  function buildCollaborationLocationData(works) {
    var locations = new Map();
    works.forEach(function (work) {
      work.authors.forEach(function (authorName) {
        if (authorName === "Sarah Juricic") {
          return;
        }
        var affiliation = (work.author_affiliations || {})[authorName];
        if (!affiliation) {
          return;
        }
        getAffiliationLocations(affiliation).forEach(function (location) {
          if (!locations.has(location.id)) {
            locations.set(location.id, {
              location: location,
              authors: new Map(),
              works: new Map()
            });
          }
          var entry = locations.get(location.id);
          entry.works.set(work.id, work);
          if (!entry.authors.has(authorName)) {
            entry.authors.set(authorName, new Map());
          }
          entry.authors.get(authorName).set(work.id, work);
        });
      });
    });
    return Array.from(locations.values());
  }

  function showCollaborationLocation(entry) {
    selectedMapLocation = entry.location.id;
    updateCollaborationMapSelection();
    collaborationMapDetails.replaceChildren();
    collaborationMapDetails.appendChild(makeElement(
      "h4", "", entry.location.city + ", " + entry.location.country
    ));
    collaborationMapDetails.appendChild(makeElement(
      "p", "", entry.works.size + " distinct shared " +
        (entry.works.size === 1 ? "publication" : "publications") +
        " across " + entry.authors.size +
        (entry.authors.size === 1 ? " co-author." : " co-authors.")
    ));

    var authors = makeElement("ul");
    Array.from(entry.authors.entries()).sort(function (a, b) {
      return b[1].size - a[1].size || a[0].localeCompare(b[0]);
    }).forEach(function (author) {
      authors.appendChild(makeElement(
        "li", "", author[0] + " (" + author[1].size +
          (author[1].size === 1 ? " paper)" : " papers)")
      ));
    });
    collaborationMapDetails.appendChild(authors);

    var works = makeElement("ul");
    Array.from(entry.works.values()).sort(function (a, b) {
      return b.year - a.year || a.title.localeCompare(b.title);
    }).forEach(function (work) {
      var item = makeElement("li");
      addPublicationLink(item, work);
      item.appendChild(document.createTextNode(" — " + work.year + ", " + work.category));
      works.appendChild(item);
    });
    collaborationMapDetails.appendChild(works);

    if (entry.location.source) {
      var source = makeElement("p");
      var sourceLink = makeElement("a", "", "Affiliation location source");
      sourceLink.href = entry.location.source;
      source.appendChild(sourceLink);
      collaborationMapDetails.appendChild(source);
    }
  }

  function updateCollaborationMapSelection() {
    collaborationMapNodes.forEach(function (node, id) {
      node.classList.toggle("is-selected", id === selectedMapLocation);
    });
  }

  function renderCollaborationMap(works) {
    var width = 1000;
    var height = 700;
    var minLongitude = -25;
    var maxLongitude = 42;
    var minLatitude = 34;
    var maxLatitude = 72;
    var margin = 28;
    var locations = buildCollaborationLocationData(works).sort(function (a, b) {
      return b.works.size - a.works.size || a.location.city.localeCompare(b.location.city);
    });
    var outline = collaborationMap.getAttribute("data-outline");
    clearSvg(collaborationMap, width, height, "Map of Europe showing co-author affiliation cities");
    collaborationMap.appendChild(svgElement("image", {
      href: outline,
      x: 0,
      y: 0,
      width: width,
      height: height,
      "aria-hidden": "true"
    }));

    collaborationLocationIndex.replaceChildren();
    collaborationMapNodes = new Map();
    if (!locations.length) {
      collaborationMap.appendChild(svgElement(
        "text", { x: 40, y: 55, class: "graph-label" },
        "No verified affiliation cities match these filters."
      ));
      collaborationMapCount.textContent = "No mappable co-author affiliations for these publications.";
      collaborationMapDetails.textContent = "No verified affiliation locations match the selected filters.";
      return;
    }

    var totalWorks = new Set();
    var points = locations.map(function (entry) {
      entry.works.forEach(function (work, id) {
        totalWorks.add(id);
      });
      var location = entry.location;
      var x = margin + ((location.longitude - minLongitude) /
        (maxLongitude - minLongitude)) * (width - 2 * margin);
      var y = margin + ((maxLatitude - location.latitude) /
        (maxLatitude - minLatitude)) * (height - 2 * margin);
      return {
        entry: entry,
        x: x,
        y: y,
        originalX: x,
        originalY: y,
        radius: 4 + Math.sqrt(entry.works.size) * 2.5
      };
    });

    for (var iteration = 0; iteration < 60; iteration += 1) {
      for (var first = 0; first < points.length; first += 1) {
        for (var second = first + 1; second < points.length; second += 1) {
          var firstPoint = points[first];
          var secondPoint = points[second];
          var dx = firstPoint.x - secondPoint.x;
          var dy = firstPoint.y - secondPoint.y;
          var distance = Math.sqrt(dx * dx + dy * dy);
          var minimumDistance = firstPoint.radius + secondPoint.radius + 5;
          if (distance >= minimumDistance) {
            continue;
          }
          if (!distance) {
            var angle = (first + second + 1) * 2.399;
            dx = Math.cos(angle);
            dy = Math.sin(angle);
            distance = 1;
          }
          var separation = (minimumDistance - distance) * 0.28;
          firstPoint.x = Math.max(20, Math.min(width - 20,
            firstPoint.x + dx / distance * separation));
          firstPoint.y = Math.max(20, Math.min(height - 20,
            firstPoint.y + dy / distance * separation));
          secondPoint.x = Math.max(20, Math.min(width - 20,
            secondPoint.x - dx / distance * separation));
          secondPoint.y = Math.max(20, Math.min(height - 20,
            secondPoint.y - dy / distance * separation));
        }
      }
    }

    var leaderLayer = svgElement("g", { "aria-hidden": "true" });
    points.forEach(function (point) {
      if (Math.hypot(point.x - point.originalX, point.y - point.originalY) > 3) {
        leaderLayer.appendChild(svgElement("line", {
          x1: point.originalX,
          y1: point.originalY,
          x2: point.x,
          y2: point.y,
          class: "map-location-leader"
        }));
      }
    });
    collaborationMap.appendChild(leaderLayer);

    points.forEach(function (point) {
      var entry = point.entry;
      var location = entry.location;
      var node = svgElement("g", {
        class: "graph-node collaboration-location-node",
        tabindex: "0",
        role: "button",
        "aria-label": location.city + ", " + location.country + ", " +
            entry.works.size + (entry.works.size === 1 ? " shared publication" : " shared publications"),
          "data-location-id": location.id
      });
      node.appendChild(svgElement("title", {}, location.city + ", " +
          location.country + " — " + entry.works.size + " shared " +
          (entry.works.size === 1 ? "publication" : "publications")));
      node.appendChild(svgElement("circle", {
          cx: point.x,
          cy: point.y,
          r: point.radius,
        fill: "#176b78",
        stroke: "#fff",
        "stroke-width": 2
      }));
      activateOnKeyboard(node, function () {
        showCollaborationLocation(entry);
      });
      collaborationMap.appendChild(node);
      collaborationMapNodes.set(location.id, node);

      var item = makeElement("li");
      var button = makeElement(
        "button", "",
        location.city + ", " + location.country + " — " + entry.works.size +
          (entry.works.size === 1 ? " paper" : " papers")
      );
      button.type = "button";
      button.addEventListener("click", function () {
        showCollaborationLocation(entry);
      });
      item.appendChild(button);
      collaborationLocationIndex.appendChild(item);
    });

    collaborationMapCount.textContent =
      locations.length + " cities · " + totalWorks.size +
      " distinct shared publications. Dot size reflects publication count.";
  }

  function colorForTopic(topic, topics) {
    return topicPalette[topics.indexOf(topic) % topicPalette.length];
  }

  function renderTopics(works) {
    var svg = document.getElementById("topics-graph");
    var topicCounts = new Map();
    works.forEach(function (work) {
      work.topics.forEach(function (topic) {
        topicCounts.set(topic, (topicCounts.get(topic) || 0) + 1);
      });
    });

    var topics = Array.from(topicCounts.keys()).sort(function (a, b) {
      return topicCounts.get(b) - topicCounts.get(a) || a.localeCompare(b);
    });
    var sortedWorks = works.slice().sort(function (a, b) {
      return a.year - b.year || a.title.localeCompare(b.title);
    });
    var width = 1200;
    var height = Math.max(520, sortedWorks.length * 28 + 48, topics.length * 56 + 48);
    clearSvg(svg, width, height, "Research topics linked to publications");

    if (!sortedWorks.length) {
      svg.appendChild(svgElement("text", { x: 30, y: 40, class: "graph-label" }, "No publications match these filters."));
      return;
    }

    var topicY = new Map();
    topics.forEach(function (topic, index) {
      topicY.set(topic, 34 + (height - 68) * (index + 0.5) / topics.length);
    });
    var workY = new Map();
    sortedWorks.forEach(function (work, index) {
      workY.set(work.id, 34 + (height - 68) * (index + 0.5) / sortedWorks.length);
    });

    var edgeLayer = svgElement("g", { "aria-hidden": "true" });
    topics.forEach(function (topic) {
      sortedWorks.forEach(function (work) {
        if (work.topics.indexOf(topic) === -1) {
          return;
        }
        var path = svgElement("path", {
          d: "M 244 " + topicY.get(topic) + " C 390 " + topicY.get(topic) +
            ", 450 " + workY.get(work.id) + ", 606 " + workY.get(work.id),
          class: "graph-edge" + (selectedTopic === topic ? " is-highlighted" : ""),
          stroke: colorForTopic(topic, topics)
        });
        if (selectedTopic && selectedTopic !== topic) {
          path.style.opacity = "0.06";
        }
        edgeLayer.appendChild(path);
      });
    });
    svg.appendChild(edgeLayer);

    svg.appendChild(svgElement("text", { x: 24, y: 22, class: "graph-label" }, "TOPICS"));
    svg.appendChild(svgElement("text", { x: 606, y: 22, class: "graph-label" }, "PUBLICATIONS"));

    topics.forEach(function (topic) {
      var y = topicY.get(topic);
      var topicCount = topicCounts.get(topic);
      var node = svgElement("g", {
        class: "graph-node" + (selectedTopic === topic ? " is-selected" : ""),
        tabindex: "0",
        role: "button",
        "aria-label": topic + ", " + topicCount +
          (topicCount === 1 ? " publication" : " publications")
      });
      var color = colorForTopic(topic, topics);
      node.appendChild(svgElement("circle", {
        cx: 230, cy: y, r: 10 + Math.min(7, Math.sqrt(topicCount)),
        fill: color
      }));
      node.appendChild(svgElement("text", {
        x: 205, y: y + 4, "text-anchor": "end", class: "graph-label"
      }, topic + " (" + topicCount + ")"));
      var matching = works.filter(function (work) {
        return work.topics.indexOf(topic) !== -1;
      });
      activateOnKeyboard(node, function () {
        selectedTopic = selectedTopic === topic ? "" : topic;
        showTopic(topic, matching);
        renderTopics(works);
      });
      svg.appendChild(node);
    });

    sortedWorks.forEach(function (work) {
      var y = workY.get(work.id);
      var node = svgElement("g", {
        class: "graph-node",
        tabindex: "0",
        role: "button",
        "aria-label": work.title + ", " + work.year + ", " + work.category
      });
      node.appendChild(svgElement("circle", {
        cx: 610, cy: y, r: 6, fill: "#344e55"
      }));
      node.appendChild(svgElement("text", {
        x: 625, y: y + 4, class: "graph-label"
      }, work.year + " · " + (work.title.length > 82 ? work.title.slice(0, 79) + "…" : work.title)));
      activateOnKeyboard(node, function () {
        showPublication(work);
      });
      svg.appendChild(node);
    });
  }

  function buildAuthorData(works) {
    var authors = new Map();
    var linkCounts = new Map();
    works.forEach(function (work) {
      work.authors.forEach(function (name) {
        if (!authors.has(name)) {
          authors.set(name, { name: name, works: [], affiliations: [] });
        }
        var author = authors.get(name);
        author.works.push(work);
        var affiliation = (work.author_affiliations || {})[name];
        if (affiliation) {
          author.affiliations.push({
            name: affiliation,
            year: work.year,
            title: work.title
          });
        }
      });

      for (var i = 0; i < work.authors.length; i += 1) {
        for (var j = i + 1; j < work.authors.length; j += 1) {
          var pair = [work.authors[i], work.authors[j]].sort();
          var key = pair[0] + "||| " + pair[1];
          linkCounts.set(key, (linkCounts.get(key) || 0) + 1);
        }
      }
    });

    var links = Array.from(linkCounts.entries()).map(function (entry) {
      var pair = entry[0].split("||| ");
      return {
        source: authors.get(pair[0]),
        target: authors.get(pair[1]),
        count: entry[1]
      };
    });
    return { authors: Array.from(authors.values()), links: links };
  }

  function getMainAffiliation(author) {
    var counts = new Map();
    author.affiliations.forEach(function (entry) {
      counts.set(entry.name, (counts.get(entry.name) || 0) + 1);
    });
    var ordered = Array.from(counts.entries()).sort(function (a, b) {
      return b[1] - a[1] || a[0].localeCompare(b[0]);
    });
    return ordered.length ? ordered[0][0] : "Not verified";
  }

  function getAffiliationColor(name) {
    if (name === "Not verified") {
      return "#9ba9ac";
    }
    var hash = 0;
    for (var index = 0; index < name.length; index += 1) {
      hash = ((hash << 5) - hash) + name.charCodeAt(index);
      hash |= 0;
    }
    return affiliationPalette[Math.abs(hash) % affiliationPalette.length];
  }

  function showAuthor(author) {
    authorDetails.replaceChildren();
    authorDetails.appendChild(makeElement("h3", "", author.name));
    var affiliations = Array.from(new Set(author.affiliations.map(function (entry) {
      return entry.name;
    })));
    if (affiliations.length) {
      authorDetails.appendChild(makeElement("p", "", "Affiliations listed in publication metadata: " + affiliations.join("; ")));
    } else {
      authorDetails.appendChild(makeElement("p", "", "Affiliation not verified in the available sources."));
    }

    var list = makeElement("ul");
    author.works.slice().sort(function (a, b) {
      return b.year - a.year || a.title.localeCompare(b.title);
    }).forEach(function (work) {
      var item = makeElement("li");
      addPublicationLink(item, work);
      var affiliation = (work.author_affiliations || {})[author.name] || "Affiliation not verified";
      item.appendChild(document.createTextNode(
        " — " + work.year + ", " + work.category + "; " + affiliation
      ));
      list.appendChild(item);
    });
    authorDetails.appendChild(list);
  }

  function showCollaboration(link) {
    selectedAuthor = "";
    selectedLink = link;
    authorSearch.value = "";
    authorSearchStatus.textContent = "";
    updateCoauthorSelection();
    authorDetails.replaceChildren();
    authorDetails.appendChild(makeElement(
      "h4", "", link.source.name + " + " + link.target.name
    ));
    authorDetails.appendChild(makeElement(
      "p", "", link.count + (link.count === 1 ? " shared publication" : " shared publications")
    ));
    var list = makeElement("ul");
    link.source.works.filter(function (work) {
      return link.target.works.indexOf(work) !== -1;
    }).sort(function (a, b) {
      return b.year - a.year || a.title.localeCompare(b.title);
    }).forEach(function (work) {
      var item = makeElement("li");
      addPublicationLink(item, work);
      item.appendChild(document.createTextNode(" — " + work.year + ", " + work.category));
      list.appendChild(item);
    });
    authorDetails.appendChild(list);
  }

  function updateCoauthorSelection() {
    if (!coauthorNetwork) {
      return;
    }
    coauthorNetwork.authorNodes.forEach(function (node, name) {
      node.classList.toggle("is-selected", name === selectedAuthor);
    });
    coauthorNetwork.linkElements.forEach(function (entry) {
      var isSelected = entry.link === selectedLink || (selectedAuthor &&
        (entry.link.source.name === selectedAuthor || entry.link.target.name === selectedAuthor));
      entry.element.classList.toggle("is-highlighted", Boolean(isSelected));
      entry.element.style.opacity = (selectedAuthor || selectedLink) && !isSelected ? "0.035" : "";
    });
  }

  function layoutAuthors(authors, links, width, height) {
    var centerX = width / 2;
    var centerY = height / 2;
    authors.forEach(function (author, index) {
      var angle = (2 * Math.PI * index / authors.length) - Math.PI / 2;
      var radius = Math.min(width, height) * 0.34;
      author.x = centerX + Math.cos(angle) * radius;
      author.y = centerY + Math.sin(angle) * radius;
      author.vx = 0;
      author.vy = 0;
      author.radius = 6 + Math.min(7, Math.sqrt(author.works.length) * 2);
    });

    for (var iteration = 0; iteration < 210; iteration += 1) {
      authors.forEach(function (author, index) {
        for (var otherIndex = index + 1; otherIndex < authors.length; otherIndex += 1) {
          var other = authors[otherIndex];
          var dx = author.x - other.x;
          var dy = author.y - other.y;
          var distanceSquared = dx * dx + dy * dy || 1;
          var repel = 3200 / distanceSquared;
          author.vx += dx * repel;
          author.vy += dy * repel;
          other.vx -= dx * repel;
          other.vy -= dy * repel;

          var minimumDistance = author.radius + other.radius + 22;
          var distance = Math.sqrt(distanceSquared);
          if (distance < minimumDistance) {
            var collision = (minimumDistance - distance) * 0.025;
            author.vx += (dx / distance) * collision;
            author.vy += (dy / distance) * collision;
            other.vx -= (dx / distance) * collision;
            other.vy -= (dy / distance) * collision;
          }
        }
        author.vx += (centerX - author.x) * 0.0007;
        author.vy += (centerY - author.y) * 0.0007;
      });

      links.forEach(function (link) {
        var dx = link.target.x - link.source.x;
        var dy = link.target.y - link.source.y;
        var distance = Math.sqrt(dx * dx + dy * dy) || 1;
        var pull = (distance - 125) * 0.0025 * Math.min(2, link.count);
        link.source.vx += dx / distance * pull;
        link.source.vy += dy / distance * pull;
        link.target.vx -= dx / distance * pull;
        link.target.vy -= dy / distance * pull;
      });

      authors.forEach(function (author) {
        author.vx *= 0.84;
        author.vy *= 0.84;
        author.x = Math.max(35, Math.min(width - 35, author.x + author.vx));
        author.y = Math.max(35, Math.min(height - 35, author.y + author.vy));
      });
    }
  }

  function renderAffiliationLegend(authors) {
    var legend = document.getElementById("affiliation-legend");
    legend.replaceChildren();
    var counts = new Map();
    authors.forEach(function (author) {
      var affiliation = getMainAffiliation(author);
      counts.set(affiliation, (counts.get(affiliation) || 0) + 1);
    });
    var affiliations = Array.from(counts.keys()).sort(function (a, b) {
      return counts.get(b) - counts.get(a) || a.localeCompare(b);
    });
    affiliations.forEach(function (affiliation) {
      var item = makeElement("span", "affiliation-legend-item");
      item.appendChild(makeElement("span", "affiliation-swatch"));
      item.firstChild.style.backgroundColor = getAffiliationColor(affiliation);
      item.appendChild(document.createTextNode(affiliation + " (" + counts.get(affiliation) + ")"));
      legend.appendChild(item);
    });
  }

  function renderAuthors(works) {
    var svg = coauthorsSvg;
    var network = buildAuthorData(works);
    var authors = network.authors;
    var links = network.links;
    var width = 1000;
    var height = 700;
    authorNames.replaceChildren();
    authors.slice().sort(function (a, b) {
      return a.name.localeCompare(b.name);
    }).forEach(function (author) {
      authorNames.appendChild(new Option(author.name, author.name));
    });
    clearSvg(svg, width, height, "Co-author network; lines indicate shared publications");

    if (!authors.length) {
      svg.appendChild(svgElement("text", { x: 30, y: 40, class: "graph-label" }, "No co-authors match these filters."));
      document.getElementById("author-index").replaceChildren();
      document.getElementById("affiliation-legend").replaceChildren();
      coauthorNetwork = null;
      svg.setAttribute("viewBox", "0 0 " + width + " " + height);
      return;
    }

    renderAffiliationLegend(authors);
    layoutAuthors(authors, links, width, height);

    var linkLayer = svgElement("g", { class: "coauthor-link-layer" });
    var linkElements = [];
    links.forEach(function (link) {
      var line = svgElement("line", {
        x1: link.source.x, y1: link.source.y,
        x2: link.target.x, y2: link.target.y,
        class: "graph-edge coauthor-edge",
        "stroke-width": Math.max(2, Math.min(5, 1 + link.count * 0.65)),
        tabindex: "0",
        role: "button",
        "aria-label": link.source.name + " and " + link.target.name +
          ", " + link.count + (link.count === 1 ? " shared publication" : " shared publications")
      });
      line.appendChild(svgElement("title", {}, link.source.name + " + " +
        link.target.name + " — " + link.count + " shared works"));
      activateOnKeyboard(line, function () {
        showCollaboration(link);
      });
      linkElements.push({ link: link, element: line });
      if (selectedAuthor && link.source.name !== selectedAuthor && link.target.name !== selectedAuthor) {
        line.style.opacity = "0.035";
      }
      if (selectedAuthor && (link.source.name === selectedAuthor || link.target.name === selectedAuthor)) {
        line.classList.add("is-highlighted");
        line.style.stroke = "#174f5c";
      }
      linkLayer.appendChild(line);
    });
    svg.appendChild(linkLayer);

    var degree = new Map();
    links.forEach(function (link) {
      degree.set(link.source.name, (degree.get(link.source.name) || 0) + link.count);
      degree.set(link.target.name, (degree.get(link.target.name) || 0) + link.count);
    });
    var labeledAuthors = new Set(authors.slice().sort(function (a, b) {
      return (degree.get(b.name) || 0) - (degree.get(a.name) || 0) ||
        a.name.localeCompare(b.name);
    }).slice(0, 20).map(function (author) { return author.name; }));
    labeledAuthors.add("Sarah Juricic");
    if (selectedAuthor) {
      labeledAuthors.add(selectedAuthor);
    }

    var authorNodes = new Map();
    var authorCircles = new Map();
    var authorLabels = new Map();
    authors.forEach(function (author) {
      var mainAffiliation = getMainAffiliation(author);
      var node = svgElement("g", {
        class: "graph-node coauthor-node" + (selectedAuthor === author.name ? " is-selected" : ""),
        tabindex: "0",
        role: "button",
        "data-author-name": author.name,
        "aria-label": author.name + ", " + author.works.length + " publications, " + mainAffiliation
      });
      var title = svgElement("title", {}, author.name + " — " + mainAffiliation +
        " — " + author.works.length + " works");
      node.appendChild(title);
      var circle = svgElement("circle", {
        cx: author.x, cy: author.y, r: author.radius,
        fill: getAffiliationColor(mainAffiliation)
      });
      node.appendChild(circle);
      authorNodes.set(author.name, node);
      authorCircles.set(author.name, circle);
      if (labeledAuthors.has(author.name)) {
        var rightSide = author.x < width / 2;
        var label = svgElement("text", {
          x: author.x + (rightSide ? author.radius + 4 : -author.radius - 4),
          y: author.y + 4,
          "text-anchor": rightSide ? "start" : "end",
          class: "graph-label"
        }, author.name);
        node.appendChild(label);
        authorLabels.set(author.name, label);
      }
      activateOnKeyboard(node, function () {
        selectedAuthor = author.name;
        selectedLink = null;
        showAuthor(author);
        authorSearch.value = author.name;
        authorSearchStatus.textContent = "";
        updateCoauthorSelection();
      });
      svg.appendChild(node);
    });
    coauthorNetwork = {
      authors: authors,
      links: links,
      width: width,
      height: height,
      authorNodes: authorNodes,
      authorCircles: authorCircles,
      authorLabels: authorLabels,
      linkElements: linkElements
    };
    svg.setAttribute("viewBox", [
      coauthorView.x, coauthorView.y, coauthorView.width, coauthorView.height
    ].join(" "));

    var index = document.getElementById("author-index");
    index.replaceChildren();
    authors.slice().sort(function (a, b) {
      return b.works.length - a.works.length || a.name.localeCompare(b.name);
    }).forEach(function (author) {
      var item = makeElement("li");
      var button = makeElement("button", "", author.name + " (" + author.works.length + ")");
      button.type = "button";
      button.addEventListener("click", function () {
        selectedAuthor = author.name;
        selectedLink = null;
        showAuthor(author);
        authorSearch.value = author.name;
        authorSearchStatus.textContent = "";
        updateCoauthorSelection();
      });
      item.appendChild(button);
      index.appendChild(item);
    });
  }

  function getSvgPoint(svg, event) {
    var point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    return point.matrixTransform(svg.getScreenCTM().inverse());
  }

  function setCoauthorView(view) {
    coauthorView = view;
    coauthorsSvg.setAttribute("viewBox", [
      view.x, view.y, view.width, view.height
    ].join(" "));
  }

  function bindCoauthorNavigation() {
    coauthorsSvg.addEventListener("pointerdown", function (event) {
      if (event.button !== 0) {
        return;
      }
      var node = event.target.closest(".coauthor-node");
      if (node && coauthorNetwork) {
        var name = node.getAttribute("data-author-name");
        var author = coauthorNetwork.authors.find(function (item) {
          return item.name === name;
        });
        if (!author) {
          return;
        }
        var point = getSvgPoint(coauthorsSvg, event);
        coauthorPointer = {
          mode: "node",
          author: author,
          offsetX: author.x - point.x,
          offsetY: author.y - point.y
        };
        coauthorsSvg.setPointerCapture(event.pointerId);
        event.preventDefault();
        return;
      }
      if (event.target.closest(".coauthor-edge")) {
        return;
      }
      coauthorPointer = {
        mode: "pan",
        clientX: event.clientX,
        clientY: event.clientY,
        view: {
          x: coauthorView.x,
          y: coauthorView.y,
          width: coauthorView.width,
          height: coauthorView.height
        }
      };
      coauthorsSvg.setPointerCapture(event.pointerId);
      event.preventDefault();
    });

    coauthorsSvg.addEventListener("pointermove", function (event) {
      if (!coauthorPointer || !coauthorNetwork) {
        return;
      }
      if (coauthorPointer.mode === "node") {
        var author = coauthorPointer.author;
        var point = getSvgPoint(coauthorsSvg, event);
        author.x = Math.max(25, Math.min(
          coauthorNetwork.width - 25, point.x + coauthorPointer.offsetX
        ));
        author.y = Math.max(25, Math.min(
          coauthorNetwork.height - 25, point.y + coauthorPointer.offsetY
        ));
        var circle = coauthorNetwork.authorCircles.get(author.name);
        circle.setAttribute("cx", author.x);
        circle.setAttribute("cy", author.y);
        var label = coauthorNetwork.authorLabels.get(author.name);
        if (label) {
          var rightSide = author.x < coauthorNetwork.width / 2;
          label.setAttribute("x", author.x + (rightSide ? author.radius + 4 : -author.radius - 4));
          label.setAttribute("y", author.y + 4);
          label.setAttribute("text-anchor", rightSide ? "start" : "end");
        }
        coauthorNetwork.linkElements.forEach(function (entry) {
          entry.element.setAttribute("x1", entry.link.source.x);
          entry.element.setAttribute("y1", entry.link.source.y);
          entry.element.setAttribute("x2", entry.link.target.x);
          entry.element.setAttribute("y2", entry.link.target.y);
        });
        return;
      }
      var rect = coauthorsSvg.getBoundingClientRect();
      var scaleX = coauthorPointer.view.width / rect.width;
      var scaleY = coauthorPointer.view.height / rect.height;
      setCoauthorView({
        x: coauthorPointer.view.x - (event.clientX - coauthorPointer.clientX) * scaleX,
        y: coauthorPointer.view.y - (event.clientY - coauthorPointer.clientY) * scaleY,
        width: coauthorPointer.view.width,
        height: coauthorPointer.view.height
      });
    });

    function endPointer(event) {
      if (coauthorPointer && coauthorsSvg.hasPointerCapture(event.pointerId)) {
        coauthorsSvg.releasePointerCapture(event.pointerId);
      }
      coauthorPointer = null;
    }
    coauthorsSvg.addEventListener("pointerup", endPointer);
    coauthorsSvg.addEventListener("pointercancel", endPointer);
    coauthorsSvg.addEventListener("wheel", function (event) {
      event.preventDefault();
      var point = getSvgPoint(coauthorsSvg, event);
      var factor = event.deltaY < 0 ? 0.9 : 1.1;
      var width = Math.max(260, Math.min(1800, coauthorView.width * factor));
      var height = Math.max(182, Math.min(1260, coauthorView.height * factor));
      var ratioX = width / coauthorView.width;
      var ratioY = height / coauthorView.height;
      setCoauthorView({
        x: point.x - (point.x - coauthorView.x) * ratioX,
        y: point.y - (point.y - coauthorView.y) * ratioY,
        width: width,
        height: height
      });
    }, { passive: false });
  }

  function renderPublicationList() {
    var list = document.getElementById("all-publications");
    list.replaceChildren();
    var ordered = publications.slice().sort(function (a, b) {
      return b.year - a.year || a.title.localeCompare(b.title);
    });
    list.parentElement.querySelector("summary").textContent =
      "Browse all " + ordered.length + " publications";
    var ul = makeElement("ul");
    ordered.forEach(function (work) {
      var item = makeElement("li");
      addPublicationLink(item, work);
      item.appendChild(makeElement(
        "span",
        "publication-meta",
        work.authors.join(", ") + " · " + work.venue + " · " + work.category + " · " + work.year
      ));
      if (work.note) {
        item.appendChild(makeElement("span", "publication-meta", work.note));
      }
      ul.appendChild(item);
    });
    list.appendChild(ul);
  }

  function render() {
    var visible = getVisiblePublications();
    countLabel.textContent = "Showing " + visible.length + " of " + publications.length + " publications.";
    selectedTopic = "";
    selectedMapLocation = "";
    selectedAuthor = "";
    selectedLink = null;
    coauthorView = { x: 0, y: 0, width: 1000, height: 700 };
    authorSearchStatus.textContent = "";
    topicDetails.textContent = "Select a topic or publication node to see details.";
    collaborationMapDetails.textContent = "Select a map dot or location to see co-authors and shared publications.";
    authorDetails.textContent = "Select a co-author node to see affiliations and shared works.";
    renderCollaborationMap(visible);
    renderTopics(visible);
    renderAuthors(visible);
  }

  function findAuthor() {
    var query = authorSearch.value.trim().toLocaleLowerCase();
    if (!query || !coauthorNetwork) {
      authorSearchStatus.textContent = "Enter a co-author name to search.";
      return;
    }
    var author = coauthorNetwork.authors.find(function (item) {
      return item.name.toLocaleLowerCase() === query;
    }) || coauthorNetwork.authors.find(function (item) {
      return item.name.toLocaleLowerCase().indexOf(query) !== -1;
    });
    if (!author) {
      authorSearchStatus.textContent = "No matching co-author in the selected publications.";
      return;
    }
    selectedAuthor = author.name;
    selectedLink = null;
    showAuthor(author);
    authorSearch.value = author.name;
    authorSearchStatus.textContent = "";
    updateCoauthorSelection();
    var node = coauthorNetwork.authorNodes.get(author.name);
    node.focus();
  }

  bindCoauthorNavigation();
  document.getElementById("find-author").addEventListener("click", findAuthor);
  authorSearch.addEventListener("keydown", function (event) {
    if (event.key === "Enter") {
      findAuthor();
    }
  });
  document.getElementById("fit-coauthors").addEventListener("click", function () {
    setCoauthorView({ x: 0, y: 0, width: 1000, height: 700 });
  });
  categoryFilter.addEventListener("change", render);
  yearFilter.addEventListener("change", render);
  renderPublicationList();
  render();
})();
