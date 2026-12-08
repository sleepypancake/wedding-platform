'use client';

import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useRef } from 'react';

gsap.registerPlugin(useGSAP, ScrollTrigger);

const STEPS = [
  { time: '15:00', title: 'Сбор гостей' },
  { time: '16:00', title: 'Церемония' },
  { time: '18:00', title: 'Праздничный ужин' },
];

export function DayStory() {
  const section = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      // без анимации пункты остаются обычным списком
      gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
        gsap
          .timeline({
            scrollTrigger: {
              trigger: section.current,
              start: 'top top',
              end: '+=150%',
              pin: true,
              scrub: true,
            },
          })
          .from('.story-step', { autoAlpha: 0, y: 40, stagger: 1 });
      });
    },
    { scope: section },
  );

  return (
    <section ref={section} className="story" aria-labelledby="story-title">
      <h2 id="story-title">Программа дня</h2>
      <ol>
        {STEPS.map((step) => (
          <li key={step.time} className="story-step">
            <time>{step.time}</time> {step.title}
          </li>
        ))}
      </ol>
    </section>
  );
}
