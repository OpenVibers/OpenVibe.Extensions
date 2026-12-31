# The Workbench: mark up a page, hand it to an agent

![A page with two marks, and the Workbench beside it](marks.webp)

**Open it.** Press **Alt+Shift+M** on any page, or the OpenVibe button and then *Mark up this page*. Press the keys again to
close it. The panel opens beside the page; the window button at its top gives it its own window, so the page keeps its full
width.

**Mark.** Choose a tool, then the page:

| Tool | What you do |
|---|---|
| Pick | Press what you mean. Arrow up takes what is round it; Enter marks without a press, for a menu that closes on one. |
| Box | Drag round it. |
| Arrow | Drag to what you mean. |
| Draw | Draw a line by hand. |
| Pin | Press the exact point. |
| Words | Press where the words go, then type them in the panel. |

Esc puts the tool down. Each mark has a number, its own words, and stays on its thing when the page scrolls.

**Write.** One sentence is enough: *The box covers the timeline.* If you know how it should be, say that below the marks.

**Take a picture.** The page, a part, or the marks. What people typed, their addresses and messages are covered; the list
*Covered in pictures and words* lets you show one thing when it is what you mean.

![What is marked](picture.webp)

**Motion.** Open Motion to slow CSS and Web Animations to half, quarter or tenth speed; Stop and step forward or back by 16.7 ms.
Pick one moving element and press *Strip of mark N* for eight time-labelled frames; private parts remain covered in every frame, and the prompt records animation timing.
Restore (or close the fold or Workbench) to release the page; video, audio and script-drawn canvas motion are not controlled.

![Eight frames of a synthetic moving box, with a private swatch covered](motion.webp)

**Find problems.** Beside Pictures, press *Find problems* to see text that is cut off, elements that make the page too wide,
and small touch targets; it reads the layout without taking a picture or changing the page.
Press a finding to see its place, then *Mark it* or *Mark all* to put the measurements into the note.
Intentional ellipses, scrollers, inline links and already enlarged touch areas are left alone; an empty list says nothing was found.

![Synthetic local example: the findings list and marked page](problems.webp)

**Copy as a prompt.** *Full* has every measurement, *Short* the essentials. Paste it into Claude Code, Codex, ChatGPT or any
other agent: it says which repository, which file and how to check. The list button at the top holds all your notes: tick
several and copy them as one.

On a website that is not ours the note is a reference: it says what you noticed and asks for nothing, unless you write what we
should do with it.

## Everybody's notes

Sign in once in the panel (*Sign in to share*). From then on your notes go to the whole staff by themselves; without a connection
they wait on your device and go out later (a picture that is gone from your device before it went out is not shown to
the staff, and the note says so; one that was on its way with no answer yet is said to be unconfirmed). While it is not
clear which account is signed in, a new note stays on your device. The list button shows them all: choose a site, a person or a status, open a note, read
its marks, say something about it. When you mark something that is marked already, the panel says by whom.

Only the writer and the owner change a note or mark it as done. On a phone, or on a computer without the extension, the same
list is at **openvibe.codes/workbench**.

![Everybody's notes, and one of them](notes.webp)

## Open a note again

Press a note in the list (yours or anybody's) and the tab goes to its page and the marks come back. A mark goes on the same
element when it is still there; on the element with the same words when the page moved it; and when neither is there, the
panel waits up to ten seconds for it (a menu, a tab or a long list that comes later) without pressing anything. If it never
comes, the mark stands where it was and its row says *This place has changed*. On a website that is not ours, press
**Alt+Shift+M** once more on the page so the Workbench may come in.

The address the tab opens is the page's own: nothing of the note is in it, and the page cannot tell a note was opened. From
**openvibe.codes/workbench**, open a note there with the panel open and press *Open its page with the marks*.

When OpenVibe.Codes has worked out where a note's marks most likely come from, the note shows those files under *Most likely
from*, each opening at its line on git.openvibe.codes.

![A note opened again: one mark found by its words, one where its place changed, one that came late](marks-back.webp)

## Send it to our agents

Under a note that is out, **Send to our agents** hands it to the agents that work on that site's repository. The owner's notes go at once; anybody else's wait until the owner lets them go (or once the owner lets that person send without asking). What goes is what was on the screen: a note changed meanwhile is read again first, and the last words and pictures go out before it is sent. Until an agent has taken it, **Take it back** returns it.

The agents' questions and answers come back as comments, with the pull request. Answer them, or say what is not right, in the same place. A website that is not ours is a reference: it is never sent.

## Let an agent join this tab

While an agent works on one of your notes, it can look at the tab you have open with you. Under a note that is out, press
**Let an agent join this tab**. It is off each time the panel opens, it covers this one tab, and only the owner can turn it on for
now (OpenVibe.Codes checks that, and the staff role, on every call).

While it runs, a blue bar at the top of the panel and a blue dot with the minutes left on the extension's button say so. The
agent sees the note's marks and can:

- **ask for a picture** of the part of the page you see. Everything on the covered list is covered, also what you showed in a
  note. The first picture waits for you to press **Send this**; after that each one goes and is listed with its time.
- **ask about one mark**: it gets the same cleaned description a note keeps, with nothing covered shown.
- **point**: a blue letter (A, B, C) on the page, at a mark or a spot of its picture. What it says about it is in the panel only.
- **ask a question**: it stands in the panel with a box for your answer, or **Do not answer**.

If the tab goes to another site the link pauses and asks again; nothing of the other site goes until you press **Let it see this
site**, and its first picture waits for **Send this** again. A second press, closing the tab or closing the panel ends it; Codes
ends it after 30 minutes, when the browser has gone quiet for 20 seconds, or when you lose the staff role. The note's history
says who joined, what was seen and asked, and where it pointed.

![The agent's link: the bar, its pointers, the pictures it got](live.webp)

## Install

- **Chrome, Edge, Brave:** unzip `openvibe-companion-staff-…-chrome.zip`, open `chrome://extensions`, switch on *Developer
  mode*, press *Load unpacked* and choose the folder.
- **Firefox:** `about:debugging`, *This Firefox*, *Load Temporary Add-on*, choose the Firefox zip. It is gone after Firefox
  closes until the add-on is signed.

It replaces the Companion if you have it: everything the Companion does is in it.
