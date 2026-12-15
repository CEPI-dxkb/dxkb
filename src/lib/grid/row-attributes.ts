interface GridRowState {
  index: number;
  selected: boolean;
  active: boolean;
}

interface GridRowAttributes {
  "data-parity": "even" | "odd";
  "data-selected"?: "true";
  "data-active"?: "true";
}

/** Data attributes the grid row styles key on; parity follows the index within the page. */
export function gridRowAttributes({
  index,
  selected,
  active,
}: GridRowState): GridRowAttributes {
  const attributes: GridRowAttributes = {
    "data-parity": index % 2 === 0 ? "even" : "odd",
  };
  if (selected) attributes["data-selected"] = "true";
  if (active) attributes["data-active"] = "true";
  return attributes;
}
