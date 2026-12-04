package main

import (
	"fmt"
	"net/http"
	"sync"
	"time"
)

// Only a refresh signal crosses this channel. Each account reads its own authorized classroom.
type classroomUpdates struct {
	mu        sync.Mutex
	listeners map[chan struct{}]int64
}

func (updates *classroomUpdates) notify(teacherID int64) {
	updates.mu.Lock()
	defer updates.mu.Unlock()
	for changes, owner := range updates.listeners {
		if owner == teacherID {
			select {
			case changes <- struct{}{}:
			default:
			}
		}
	}
}

func (updates *classroomUpdates) subscribe(teacherID int64) (chan struct{}, func()) {
	changes := make(chan struct{}, 1)
	updates.mu.Lock()
	if updates.listeners == nil {
		updates.listeners = make(map[chan struct{}]int64)
	}
	updates.listeners[changes] = teacherID
	updates.mu.Unlock()
	return changes, func() {
		updates.mu.Lock()
		delete(updates.listeners, changes)
		updates.mu.Unlock()
	}
}

// The handler returns only after its changes have committed. A failed mutation sends no event.
func (a *app) classroomMutation(pattern, role string, handle endpoint) {
	a.route(pattern, role, func(w http.ResponseWriter, r apiRequest) error {
		if err := handle(w, r); err != nil {
			return err
		}
		a.classroomChanges.notify(r.user.TeacherID)
		return nil
	})
}

func (a *app) watchClassroom(w http.ResponseWriter, r apiRequest) error {
	changes, unsubscribe := a.classroomChanges.subscribe(r.user.TeacherID)
	defer unsubscribe()
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("X-Accel-Buffering", "no")
	controller := http.NewResponseController(w)
	heartbeat := time.NewTicker(25 * time.Second)
	defer heartbeat.Stop()
	// Refresh on connection as a change may have occurred since the initial load or during a disconnect.
	message := "data: refresh\n\n"
	for {
		if _, err := fmt.Fprint(w, message); err != nil {
			return nil
		}
		if err := controller.Flush(); err != nil {
			return nil
		}
		select {
		case <-r.Context().Done():
			return nil
		case <-changes:
			message = "data: refresh\n\n"
		case <-heartbeat.C:
			message = ": keepalive\n\n"
		}
	}
}
