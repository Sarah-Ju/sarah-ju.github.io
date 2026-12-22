---
layout: archive
title: "Publications"
permalink: /publications/
author_profile: true
---

The catalogue below covers journal articles, peer-reviewed conference papers, workshops, reports, and magazine contributions listed in my CV. You can also find my articles on [ResearchGate](https://www.researchgate.net/profile/Sarah-Juricic).

Explore the interactive maps:

- [Collaboration map across Europe](/publication-map/#collaboration-map)
- [Research topics](/publication-map/#topics)
- [Co-authors and affiliations](/publication-map/#coauthors)

{% assign works = site.data.publication_graph | sort: "year" | reverse %}

{% for work in works %}
- {% if work.page_url %}[{{ work.title }}]({{ work.page_url }}){% elsif work.url %}[{{ work.title }}]({{ work.url }}){% else %}{{ work.title }}{% endif %} — {{ work.authors | join: ", " }}. *{{ work.venue }}* ({{ work.year }}; {{ work.category }}).
{% endfor %}
