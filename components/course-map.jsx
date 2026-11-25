"use client";

import { useEffect, useRef } from "react";
import { Flag, Timer } from "lucide-react";

const width = 760;
const height = 270;
const outbound = "#ffd29b";
const returning = "#ff829f";

function drawArrow(context, x, y, angle, color) {
  context.save();
  context.translate(x, y);
  context.rotate(angle);
  context.fillStyle = color;
  context.beginPath();
  context.moveTo(12, 0);
  context.lineTo(-7, -8);
  context.lineTo(-7, 8);
  context.closePath();
  context.fill();
  context.restore();
}

function drawCourse(canvas) {
  const context = canvas.getContext("2d");
  if (!context) return;

  context.scale(2, 2);
  const contours = [
    [118, 32, "M -245 48 C -178 -79 -68 -110 48 -65 S 156 41 88 99 S -134 147 -245 48 Z"],
    [554, 249, "M -66 62 C -118 8 -80 -56 18 -75 S 177 -59 236 9 S 152 111 37 111 S -14 115 -66 62 Z"],
  ];
  context.strokeStyle = "#f6a8b334";
  for (const [x, y, path] of contours) {
    const contour = new Path2D(path);
    for (const scale of [0.7, 0.94, 1.18, 1.45, 1.75, 2.08, 2.44]) {
      context.save();
      context.translate(x, y);
      context.scale(scale, scale);
      context.lineWidth = 1 / scale;
      context.stroke(contour);
      context.restore();
    }
  }

  const trail = new Path2D("M 60 171 C 102 199 140 197 179 151 S 240 99 279 126 S 329 184 375 153 S 433 64 480 88 S 541 135 581 106 S 646 77 700 101");

  context.lineJoin = "round";
  context.lineCap = "round";
  context.strokeStyle = "#100b11";
  context.lineWidth = 13;
  context.stroke(trail);
  context.strokeStyle = outbound;
  context.lineWidth = 4;
  context.stroke(trail);
  drawArrow(context, 375, 153, -0.64, outbound);

  context.save();
  context.translate(0, 19);
  context.strokeStyle = "#100b11";
  context.lineWidth = 13;
  context.stroke(trail);
  context.strokeStyle = returning;
  context.lineWidth = 4;
  context.setLineDash([8, 10]);
  context.stroke(trail);
  drawArrow(context, 375, 153, Math.PI - 0.64, returning);
  context.restore();

  for (const [x, y] of [[60, 171], [700, 101]]) {
    context.strokeStyle = "#fff0e9";
    context.fillStyle = "#452032";
    context.lineWidth = 3;
    context.beginPath();
    context.roundRect(x - 12, y - 8, 24, 35, 12);
    context.fill();
    context.stroke();
    for (const [offset, color] of [[0, outbound], [19, returning]]) {
      context.fillStyle = color;
      context.beginPath();
      context.arc(x, y + offset, 4.5, 0, Math.PI * 2);
      context.fill();
    }
  }
}

export default function CourseMap() {
  const canvas = useRef(null);
  useEffect(() => {
    const element = canvas.current;
    element.width = width * 2;
    drawCourse(element);
  }, []);

  return <figure className="course-map" aria-labelledby="course-map-title">
    <div className="course-map-graphic">
      <div className="course-map-key">
        <span>Course schematic</span>
        <span><i className="course-key-outbound"/> Outbound <i className="course-key-return"/> Return</span>
      </div>
      <canvas ref={canvas} width={width * 2} height={height * 2} aria-hidden="true"/>
      <div className="course-map-endpoints">
        <div><strong>Start / Finish</strong><span>Same point</span></div>
        <div><strong>Flag booth</strong><span>About 2 km out</span></div>
      </div>
    </div>
    <figcaption className="course-map-details">
      <h3 id="course-map-title">The Jai Valley course</h3>
      <p>Follow the off-road track for about 2 km, collect a flag at the booth, then retrace the route to the starting point.</p>
      <div><Flag size={19} aria-hidden="true"/><span>About 4 km round trip</span></div>
      <div><Timer size={19} aria-hidden="true"/><span>Scored on the full elapsed time plus any penalties</span></div>
    </figcaption>
  </figure>;
}
