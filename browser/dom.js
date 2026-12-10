"use strict";

const byId = id => document.getElementById(id);
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

function appendSvg(tag, attributes, parent, label) {
  const element = document.createElementNS(SVG_NAMESPACE, tag);
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, value);
  }
  if (label !== undefined) element.textContent = label;
  parent.append(element);
  return element;
}

function appendButton(parent, label, action, accessibleLabel = label) {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = label;
  element.setAttribute("aria-label", accessibleLabel);
  element.addEventListener("click", action);
  parent.append(element);
  return element;
}

function bindSvgButton(element, action) {
  element.addEventListener("click", event => {
    event.stopPropagation();
    action();
  });
  element.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      action();
    }
  });
}
