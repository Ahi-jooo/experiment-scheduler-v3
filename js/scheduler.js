// Schedule calculation logic

// Parses HH:MM to minutes from midnight
function timeToMin(timeStr) {
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + m;
}

// Formats minutes from midnight to HH:MM
function minToTime(mins) {
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
}

// Checks if a given time block overlaps with any unavailable rules
function hasConflict(currentDate, startMin, endMin, unavailableTimes) {
  // Convert current date context
  const dayOfWeek = currentDate.getDay(); // 0: Sun ... 6: Sat
  const dateStr = currentDate.toISOString().split('T')[0];

  for (const rule of unavailableTimes) {
    let ruleMatchesDay = false;
    if (rule.type === 'weekly' && parseInt(rule.day, 10) === dayOfWeek) {
      ruleMatchesDay = true;
    } else if (rule.type === 'single' && rule.date === dateStr) {
      ruleMatchesDay = true;
    }

    if (ruleMatchesDay) {
      const ruleStart = timeToMin(rule.start);
      const ruleEnd = timeToMin(rule.end);
      
      // Conflict condition: max(startMin, ruleStart) < min(endMin, ruleEnd)
      if (Math.max(startMin, ruleStart) < Math.min(endMin, ruleEnd)) {
        return ruleEnd; // Return time when rule ends, to attempt jump
      }
    }
  }

  return null; // No conflict
}

/**
 * Calculates start and end times for each step
 * @param {string} startHHMM - "09:00" format
 * @param {Array} steps - List of steps
 * @param {Array} unavailableTimes - Rules of unavailable times
 * @param {Date} startDate - Initial date
 * @returns {Array} List of calculated blocks
 */
function generateSchedule(startHHMM, steps, unavailableTimes, startDateStr) {
  let blocks = [];
  
  let currentMin = timeToMin(startHHMM);
  
  // Create Date object correctly handling timezones (avoiding UTC shift issues on YYYY-MM-DD)
  let currentDate = startDateStr ? new Date(startDateStr + 'T00:00:00') : new Date();
  currentDate.setHours(0, 0, 0, 0); 

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const duration = parseInt(step.durationMin, 10);
    if (!duration || duration <= 0) continue;

    if (step.type === 'action') {
      // Find a slot for action
      let slotFound = false;
      let conflictEndMin = null;

      // Because duration can exceed 24h, we may just check the start piece for conflict.
      // But let's check iteratively against current day's rules.
      while (!slotFound) {
        // We only check if the start of the action conflicts
        // Since experiment possible time is 24h, we don't bound it to 22:00
        conflictEndMin = hasConflict(currentDate, currentMin, currentMin + duration, unavailableTimes);
        
        if (conflictEndMin !== null) {
          // Jump to end of conflict
          currentMin = Math.max(currentMin, conflictEndMin);
          
          // Normalize if jump pushes past midnight
          while (currentMin >= 24 * 60) {
            currentMin -= 24 * 60;
            currentDate.setDate(currentDate.getDate() + 1);
          }
        } else {
          // Fits perfectly past the conflict
          slotFound = true;
        }
      }
      
      const endMin = currentMin + duration;
      blocks.push({
        ...step,
        originalIndex: i,
        startMin: currentMin,
        endMin: endMin,
        date: new Date(currentDate),
        startTimeStr: minToTime(currentMin),
        endTimeStr: minToTime(endMin),
        actualDuration: duration
      });
      
      currentMin = endMin;
      // Normalize after adding duration
      while (currentMin >= 24 * 60) {
        currentMin -= 24 * 60;
        currentDate.setDate(currentDate.getDate() + 1);
      }
    } else {
      // Wait time - can happen anytime, even overnight or during conflicts
      // Since experimentable time is 24 hours, we don't strictly need to split it,
      // but to maintain UI consistency for wait, we can just push it as a single block 
      // or split it just like we used to. We will unify to single block since FullCalendar handles it well.
      
      const endMin = currentMin + duration;
      blocks.push({
        ...step,
        originalIndex: i,
        startMin: currentMin,
        endMin: endMin,
        date: new Date(currentDate),
        startTimeStr: minToTime(currentMin),
        endTimeStr: minToTime(endMin),
        actualDuration: duration
      });
      
      currentMin = endMin;
      // Normalize after adding duration
      while (currentMin >= 24 * 60) {
        currentMin -= 24 * 60;
        currentDate.setDate(currentDate.getDate() + 1);
      }
    }
  }

  return blocks;
}
