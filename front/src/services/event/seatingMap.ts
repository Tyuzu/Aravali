// Define the structure of a single seat
export interface Seat {
  row: number;
  col: number;
  status: "available" | "booked" | "VIP" | string;
}

/**
 * Displays the seating map inside the given container element.
 */
async function displaySeatingMap(
  venueList: HTMLElement,
  place: string,
  _eventid: string | number,
  isLoggedIn: boolean
): Promise<void> {
  venueList.replaceChildren(); // Clear existing content

  // Create a container for the venue
  const container = document.createElement("div");
  container.classList.add("venue-container");

  // Add the venue name
  const placeInfo = document.createElement("p");
  const venueLabel = document.createElement("strong");
  venueLabel.textContent = "Venue:";
  placeInfo.append(venueLabel, document.createTextNode(` ${place}`));
  container.appendChild(placeInfo);

  // Create the canvas for the seating map
  const canvas = document.createElement("canvas");
  canvas.width = 600; // Adjust as needed
  canvas.height = 200; // Adjust as needed
  canvas.classList.add("seating-chart");
  container.appendChild(canvas);

  venueList.appendChild(container);

  // Get seating data from API or mock data
  const seatData: Seat[] = await fetchSeatData(_eventid);

  // Render the seating chart
  renderSeatingChart(canvas, seatData, isLoggedIn);
}

/**
 * Function to fetch seat availability from the backend
 */
async function fetchSeatData(eventid: string | number): Promise<Seat[]> {
  try {
    const response = await fetch(`/api/v1/events/event/${encodeURIComponent(String(eventid))}`, {
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      return [];
    }

    const event = (await response.json()) as { seats?: unknown };
    if (!Array.isArray(event.seats)) {
      return [];
    }

    return event.seats.flatMap((seat: unknown): Seat[] => {
      if (!seat || typeof seat !== "object") {
        return [];
      }
      const candidate = seat as Partial<Seat>;
      if (!Number.isFinite(candidate.row) || !Number.isFinite(candidate.col)) {
        return [];
      }
      return [
        {
          row: Number(candidate.row),
          col: Number(candidate.col),
          status: typeof candidate.status === "string" ? candidate.status : "available",
        },
      ];
    });
  } catch (error) {
    console.error("Failed to load seating data:", error);
    return [];
  }
}

/**
 * Function to render the seating chart on the canvas
 */
function renderSeatingChart(
  canvas: HTMLCanvasElement,
  seatData: Seat[],
  isLoggedIn: boolean
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return;
  }

  const seatSize = 40; // Size of each seat
  const padding = 10; // Space between seats

  // Draw seats
  seatData.forEach(({ row, col, status }) => {
    const x = col * (seatSize + padding);
    const y = row * (seatSize + padding);

    // Seat colors based on status
    let color: string;
    if (status === "available") {
      color = "green";
    } else if (status === "booked") {
      color = "red";
    } else if (status === "VIP") {
      color = "gold";
    } else {
      color = "gray";
    }

    ctx.fillStyle = color;
    ctx.fillRect(x, y, seatSize, seatSize);

    // Outline
    ctx.strokeStyle = "black";
    ctx.strokeRect(x, y, seatSize, seatSize);
  });

  // Handle seat selection if user is logged in
  if (isLoggedIn) {
    canvas.addEventListener("click", (event: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const mouseX = event.clientX - rect.left;
      const mouseY = event.clientY - rect.top;

      seatData.forEach((seat) => {
        const x = seat.col * (seatSize + padding);
        const y = seat.row * (seatSize + padding);

        if (mouseX >= x && mouseX <= x + seatSize && mouseY >= y && mouseY <= y + seatSize) {
          if (seat.status === "available") {
            alert(`Seat at Row ${seat.row}, Column ${seat.col} selected!`);
            // Here, you can send the selection to the backend
          } else {
            alert("This seat is not available.");
          }
        }
      });
    });
  }
}

export { displaySeatingMap };
