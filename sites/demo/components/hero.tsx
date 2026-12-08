'use client';

import { MotionConfig, motion } from 'motion/react';

export function Hero() {
  return (
    // reducedMotion="user": при prefers-reduced-motion остаётся только проявление
    <MotionConfig reducedMotion="user">
      <motion.header
        className="hero"
        initial={{ opacity: 0, y: 32 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, ease: 'easeOut' }}
      >
        <p>Приглашаем на свадьбу</p>
        <h1>Имя и Имя</h1>
        <p>Дата и место торжества</p>
      </motion.header>
    </MotionConfig>
  );
}
