
import "../../../css/ui/TicketCard.css";
import { createElement } from "../../components/createElement.js";
import { applyButtonColors } from "../../utils/lumicolor.js";
import Button from "../base/Button.js";

export const DEFAULT_TICKET_COLOR = "#f3f3f3";

export interface TicketCardProps {
  isl?: boolean;
  creator?: boolean;

  name: string;
  price: string | number;
  currency?: string;
  priceIsMinorUnit?: boolean;

  quantity: number;
  color: string;

  seatstart?: string | number;
  seatend?: string | number;

  attributes?: Record<string, unknown>;

  onClick?: (name: string, quantity: number) => void;
  onEdit?: () => void;
  onDelete?: () => void;
}

const formatPrice = (
  price: string | number,
  currency: string,
  isMinorUnit: boolean
): string => {
  const amount = Number(price);

  if (!Number.isFinite(amount)) return String(price);

  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(isMinorUnit ? amount / 100 : amount);
};

const TicketCard = ({
  isl,
  creator,
  name,
  price,
  currency = "USD",
  priceIsMinorUnit = false,
  quantity,
  color,
  seatstart,
  seatend,
  attributes = {},
  onClick,
  onEdit,
  onDelete,
}: TicketCardProps): HTMLDivElement => {
  const isSoldOut = quantity <= 0;
  const formattedPrice = formatPrice(
    price,
    currency,
    priceIsMinorUnit
  );

  const hasSeats =
    seatstart !== undefined &&
    seatend !== undefined &&
    seatstart !== "" &&
    seatend !== "";

  // Ticket decorative elements
  const corner = createElement("div", {
    class: "corner",
    "aria-hidden": "true",
  });

  const perforation = createElement("div", {
    class: "perforation",
  });

  const stripe = createElement(
    "div",
    {
      class: "stripe-container",
      "aria-hidden": "true",
    },
    [perforation]
  );

  // Main content
  const title = createElement(
    "h2",
    { class: "ticket-title" },
    [name]
  );

  const contentChildren: (HTMLElement | string)[] = [title];

  // Seat information
  if (hasSeats) {
    contentChildren.push(
      createElement(
        "p",
        {
          class: "ticket-seats",
          "aria-label": `Seats ${seatstart} to ${seatend}`,
        },
        [`Seats ${seatstart}–${seatend}`]
      )
    );
  }

  // Price
  const priceGroup = createElement(
    "div",
    { class: "ticket-price-group" },
    [
      createElement(
        "span",
        { class: "ticket-price-label" },
        ["Ticket price"]
      ),
      createElement(
        "span",
        {
          class: "ticket-price",
          "aria-label": `Price ${formattedPrice}`,
        },
        [formattedPrice]
      ),
    ]
  );

  // Availability
  const available = createElement(
    "span",
    {
      class: isSoldOut
        ? "ticket-available is-sold-out"
        : "ticket-available",
      role: "status",
    },
    [isSoldOut ? "Sold out" : `${quantity} left`]
  );

  const info = createElement(
    "div",
    { class: "tickinfo" },
    [priceGroup, available]
  );

  contentChildren.push(info);

  // Buyer action
  if (!creator && isl) {
    const button = Button({
      title: isSoldOut ? "Sold Out" : "Buy Ticket",
      id: "",
      classes: "buttonx primary ticket-buy-button",
    }) as HTMLButtonElement;

    button.type = "button";

    if (!isSoldOut) {
      if (onClick) {
        button.addEventListener("click", () => {
          onClick(name, quantity);
        });
      }

      applyButtonColors(button, color);
    } else {
      button.disabled = true;
      button.classList.add("sold-out");
    }

    contentChildren.push(button);
  }

  const content = createElement(
    "div",
    { class: "content" },
    contentChildren
  );

  // Creator actions
  const cardChildren: HTMLElement[] = [
    corner,
    stripe,
    content,
  ];

  if (creator) {
    const actions = createElement(
      "div",
      { class: "ticket-actions" },
      []
    );

    const editButton = createElement(
      "button",
      {
        type: "button",
        class: "ticket-edit-button",
        "aria-label": `Edit ${name}`,
      },
      ["Edit"]
    ) as HTMLButtonElement;

    editButton.addEventListener("click", (event) => {
      event.stopPropagation();
      onEdit?.();
    });

    const deleteButton = createElement(
      "button",
      {
        type: "button",
        class: "ticket-delete-button",
        "aria-label": `Delete ${name}`,
      },
      ["Delete"]
    ) as HTMLButtonElement;

    deleteButton.addEventListener("click", (event) => {
      event.stopPropagation();
      onDelete?.();
    });

    actions.append(editButton, deleteButton);
    cardChildren.push(actions);
  }

  const existingStyle =
    typeof attributes.style === "object" &&
    attributes.style !== null
      ? (attributes.style as Record<string, string>)
      : {};

  const card = createElement(
    "div",
    {
      class: isSoldOut
        ? "ticket-card is-sold-out"
        : "ticket-card",
      role: "region",
      "aria-label": `Ticket: ${name}`,
      ...attributes,
      style: {
        ...existingStyle,
        "--ticket-accent": color || DEFAULT_TICKET_COLOR,
      },
    },
    cardChildren
  ) as HTMLDivElement;

  return card;
};

export default TicketCard;
