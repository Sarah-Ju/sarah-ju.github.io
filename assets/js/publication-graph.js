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

  var categoryFilter = document.getElementById("publication-category");
  var yearFilter = document.getElementById("publication-year");
  var countLabel = document.getElementById("publication-count");
  var topicDetails = document.getElementById("topic-details");
  var authorDetails = document.getElementById("author-details");
  var topicPalette = [
    "#176b78", "#bf6b2e", "#5b7f3b", "#805b91", "#a3455c",
    "#3975a8", "#a38320", "#507d73", "#775d43", "#6f779e"
  ];
  var affiliationPalette = [
    "#176b78", "#bf6b2e", "#5b7f3b", "#805b91", "#a3455c",
    "#3975a8", "#a38320", "#507d73", "#775d43", "#6f779e"
  ];
  var selectedTopic = "";
  var selectedAuthor = "";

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
      var item = makeElement("span");
      item.appendChild(makeElement("span"));
      item.firstChild.style.backgroundColor = getAffiliationColor(affiliation);
      item.appendChild(document.createTextNode(affiliation + " (" + counts.get(affiliation) + ")"));
      legend.appendChild(item);
    });
  }

  function renderAuthors(works) {
    var svg = document.getElementById("coauthors-graph");
    var network = buildAuthorData(works);
    var authors = network.authors;
    var links = network.links;
    var width = 1000;
    var height = 700;
    clearSvg(svg, width, height, "Co-author network; lines indicate shared publications");

    if (!authors.length) {
      svg.appendChild(svgElement("text", { x: 30, y: 40, class: "graph-label" }, "No co-authors match these filters."));
      document.getElementById("author-index").replaceChildren();
      return;
    }

    renderAffiliationLegend(authors);
    layoutAuthors(authors, links, width, height);

    var linkLayer = svgElement("g", { "aria-hidden": "true" });
    links.forEach(function (link) {
      var line = svgElement("line", {
        x1: link.source.x, y1: link.source.y,
        x2: link.target.x, y2: link.target.y,
        class: "graph-edge",
        "stroke-width": Math.min(3, 0.7 + link.count * 0.55)
      });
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

    authors.forEach(function (author) {
      var mainAffiliation = getMainAffiliation(author);
      var node = svgElement("g", {
        class: "graph-node" + (selectedAuthor === author.name ? " is-selected" : ""),
        tabindex: "0",
        role: "button",
        "aria-label": author.name + ", " + author.works.length + " publications, " + mainAffiliation
      });
      var title = svgElement("title", {}, author.name + " — " + mainAffiliation +
        " — " + author.works.length + " works");
      node.appendChild(title);
      node.appendChild(svgElement("circle", {
        cx: author.x, cy: author.y, r: author.radius,
        fill: getAffiliationColor(mainAffiliation)
      }));
      if (labeledAuthors.has(author.name)) {
        var rightSide = author.x < width / 2;
        node.appendChild(svgElement("text", {
          x: author.x + (rightSide ? author.radius + 4 : -author.radius - 4),
          y: author.y + 4,
          "text-anchor": rightSide ? "start" : "end",
          class: "graph-label"
        }, author.name));
      }
      activateOnKeyboard(node, function () {
        selectedAuthor = author.name;
        showAuthor(author);
        renderAuthors(works);
      });
      svg.appendChild(node);
    });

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
        showAuthor(author);
        renderAuthors(works);
      });
      item.appendChild(button);
      index.appendChild(item);
    });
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
    selectedAuthor = "";
    topicDetails.textContent = "Select a topic or publication node to see details.";
    authorDetails.textContent = "Select a co-author node to see affiliations and shared works.";
    renderTopics(visible);
    renderAuthors(visible);
  }

  categoryFilter.addEventListener("change", render);
  yearFilter.addEventListener("change", render);
  renderPublicationList();
  render();
})();
