import { describe, it, expect } from 'vitest'
import {
  boardFor, nextOrder, neighborLeft, moveTask, deleteList, renameList, addList,
  datedTasksToEvents, openThreads, type Board,
} from './tasks'
import type { Scope } from './scope'
import { EVERYONE } from './scope'
import type { TaskDoc, TaskListDoc, PersonDoc } from '../data/schema'

function task(overrides: Partial<TaskDoc>): TaskDoc {
  return {
    $id: 't0', personId: 'p0', listId: 'l0', title: 'Task', desc: '', date: '',
    looseEnd: false, done: false, order: 0, updatedAt: '', ...overrides,
  }
}

function list(overrides: Partial<TaskListDoc>): TaskListDoc {
  return { $id: 'l0', name: 'To do', order: 0, updatedAt: '', ...overrides }
}

function person(overrides: Partial<PersonDoc>): PersonDoc {
  return {
    $id: 'p0', name: 'Person', circleId: 'c0', city: '', country: '', hue: 0,
    cadence: { every: 1, unit: 'months' }, lastContactAt: '', addr: '', lat: null, lng: null,
    bday: '', tz: null, archived: false, snoozedUntil: '', updatedAt: '', ...overrides,
  }
}

describe('boardFor', () => {
  it('sorts lists by order, not input order', () => {
    const lists = [list({ $id: 'l2', order: 2 }), list({ $id: 'l0', order: 0 }), list({ $id: 'l1', order: 1 })]
    const board = boardFor([], lists, EVERYONE, [])
    expect(board.lists.map((l) => l.$id)).toEqual(['l0', 'l1', 'l2'])
  })

  it('drops looseEnd tasks (a thread never reaches the board)', () => {
    const people = [person({ $id: 'p0' })]
    const tasks = [task({ $id: 't1', personId: 'p0', looseEnd: true }), task({ $id: 't2', personId: 'p0', looseEnd: false })]
    const board = boardFor(tasks, [], EVERYONE, people)
    expect(board.tasks.map((t) => t.$id)).toEqual(['t2'])
  })

  it('keeps only in-scope tasks under person scope', () => {
    const scope: Scope = { kind: 'person', id: 'lena', name: 'Lena' }
    const people = [person({ $id: 'lena' }), person({ $id: 'sam' })]
    const tasks = [task({ $id: 't1', personId: 'lena' }), task({ $id: 't2', personId: 'sam' })]
    const board = boardFor(tasks, [], scope, people)
    expect(board.tasks.map((t) => t.$id)).toEqual(['t1'])
  })

  it("keeps only circle members' tasks under circle scope", () => {
    const scope: Scope = { kind: 'circle', id: 'work', name: 'Work' }
    const people = [person({ $id: 'p1', circleId: 'work' }), person({ $id: 'p2', circleId: 'family' })]
    const tasks = [task({ $id: 't1', personId: 'p1' }), task({ $id: 't2', personId: 'p2' })]
    const board = boardFor(tasks, [], scope, people)
    expect(board.tasks.map((t) => t.$id)).toEqual(['t1'])
  })

  it("keeps every active person's tasks under everyone scope", () => {
    const people = [person({ $id: 'p1' }), person({ $id: 'p2' })]
    const tasks = [task({ $id: 't1', personId: 'p1' }), task({ $id: 't2', personId: 'p2' })]
    const board = boardFor(tasks, [], EVERYONE, people)
    expect(board.tasks.map((t) => t.$id)).toEqual(['t1', 't2'])
  })

  it("keeps personId: '' tasks under everyone scope", () => {
    const people = [person({ $id: 'p1' })]
    const tasks = [task({ $id: 't1', personId: '' })]
    const board = boardFor(tasks, [], EVERYONE, people)
    expect(board.tasks.map((t) => t.$id)).toEqual(['t1'])
  })

  it("keeps personId: '' tasks under circle scope", () => {
    const scope: Scope = { kind: 'circle', id: 'work', name: 'Work' }
    const people = [person({ $id: 'p1', circleId: 'work' })]
    const tasks = [task({ $id: 't1', personId: '' })]
    const board = boardFor(tasks, [], scope, people)
    expect(board.tasks.map((t) => t.$id)).toEqual(['t1'])
  })

  it("hides personId: '' tasks under person scope", () => {
    const scope: Scope = { kind: 'person', id: 'lena', name: 'Lena' }
    const people = [person({ $id: 'lena' })]
    const tasks = [task({ $id: 't1', personId: '' })]
    const board = boardFor(tasks, [], scope, people)
    expect(board.tasks.map((t) => t.$id)).toEqual([])
  })

  it("excludes an archived person's tasks (falls out of scopeIds)", () => {
    const people = [person({ $id: 'p1', archived: false }), person({ $id: 'p2', archived: true })]
    const tasks = [task({ $id: 't1', personId: 'p1' }), task({ $id: 't2', personId: 'p2' })]
    const board = boardFor(tasks, [], EVERYONE, people)
    expect(board.tasks.map((t) => t.$id)).toEqual(['t1'])
  })

  it('does not mutate the input arrays', () => {
    const lists = [list({ $id: 'l1', order: 1 }), list({ $id: 'l0', order: 0 })]
    const tasks = [task({ $id: 't1' })]
    const listsCopy = [...lists]
    const tasksCopy = [...tasks]
    boardFor(tasks, lists, EVERYONE, [person({ $id: 'p0' })])
    expect(lists).toEqual(listsCopy)
    expect(tasks).toEqual(tasksCopy)
  })
})

describe('nextOrder', () => {
  it('max+1 in a populated list', () => {
    const tasks = [task({ $id: 't1', listId: 'l0', order: 0 }), task({ $id: 't2', listId: 'l0', order: 3 })]
    expect(nextOrder(tasks, 'l0')).toBe(4)
  })

  it('0 in an empty list', () => {
    expect(nextOrder([], 'l0')).toBe(0)
  })

  it('ignores tasks in other lists', () => {
    const tasks = [task({ $id: 't1', listId: 'l1', order: 9 })]
    expect(nextOrder(tasks, 'l0')).toBe(0)
  })
})

describe('neighborLeft', () => {
  it('returns the left neighbour in order sequence', () => {
    const lists = [list({ $id: 'l0', order: 0 }), list({ $id: 'l1', order: 1 }), list({ $id: 'l2', order: 2 })]
    expect(neighborLeft(lists, 'l2')).toBe('l1')
  })

  it("returns '' for the leftmost", () => {
    const lists = [list({ $id: 'l0', order: 0 }), list({ $id: 'l1', order: 1 })]
    expect(neighborLeft(lists, 'l0')).toBe('')
  })

  it("returns '' for an unknown id", () => {
    const lists = [list({ $id: 'l0', order: 0 })]
    expect(neighborLeft(lists, 'unknown')).toBe('')
  })

  it('works when input array order differs from order sequence', () => {
    const lists = [list({ $id: 'l2', order: 2 }), list({ $id: 'l0', order: 0 }), list({ $id: 'l1', order: 1 })]
    expect(neighborLeft(lists, 'l2')).toBe('l1')
  })
})

describe('moveTask', () => {
  it('moves and re-orders to nextOrder', () => {
    const board: Board = {
      lists: [list({ $id: 'l0' }), list({ $id: 'l1' })],
      tasks: [
        task({ $id: 't1', listId: 'l0', order: 0 }),
        task({ $id: 't2', listId: 'l1', order: 5 }),
      ],
    }
    const result = moveTask(board, 't1', 'l1')
    const moved = result.tasks.find((t) => t.$id === 't1')
    expect(moved).toEqual(expect.objectContaining({ listId: 'l1', order: 6 }))
  })

  it('no-op for an unknown task id', () => {
    const board: Board = { lists: [list({ $id: 'l0' })], tasks: [task({ $id: 't1', listId: 'l0' })] }
    const result = moveTask(board, 'unknown', 'l0')
    expect(result).toEqual(board)
  })

  it('no-op when already in the target list', () => {
    const board: Board = { lists: [list({ $id: 'l0' })], tasks: [task({ $id: 't1', listId: 'l0', order: 2 })] }
    const result = moveTask(board, 't1', 'l0')
    expect(result).toEqual(board)
  })

  it('leaves every other task untouched', () => {
    const board: Board = {
      lists: [list({ $id: 'l0' }), list({ $id: 'l1' })],
      tasks: [
        task({ $id: 't1', listId: 'l0', order: 0 }),
        task({ $id: 't2', listId: 'l0', order: 1 }),
      ],
    }
    const result = moveTask(board, 't1', 'l1')
    const untouched = result.tasks.find((t) => t.$id === 't2')
    expect(untouched).toEqual(board.tasks[1])
  })

  it('does not mutate the input board', () => {
    const board: Board = {
      lists: [list({ $id: 'l0' }), list({ $id: 'l1' })],
      tasks: [task({ $id: 't1', listId: 'l0', order: 0 })],
    }
    const snapshot = JSON.parse(JSON.stringify(board))
    moveTask(board, 't1', 'l1')
    expect(board).toEqual(snapshot)
  })
})

describe('deleteList', () => {
  it('removes the list', () => {
    const board: Board = {
      lists: [list({ $id: 'l0', order: 0 }), list({ $id: 'l1', order: 1 })],
      tasks: [],
    }
    const result = deleteList(board, 'l1')
    expect(result.lists.map((l) => l.$id)).toEqual(['l0'])
  })

  it('its tasks land in the left neighbour with fresh orders', () => {
    const board: Board = {
      lists: [list({ $id: 'l0', order: 0 }), list({ $id: 'l1', order: 1 })],
      tasks: [
        task({ $id: 't1', listId: 'l0', order: 0 }),
        task({ $id: 't2', listId: 'l1', order: 0 }),
      ],
    }
    const result = deleteList(board, 'l1')
    const moved = result.tasks.find((t) => t.$id === 't2')
    expect(moved).toEqual(expect.objectContaining({ listId: 'l0', order: 1 }))
  })

  it("leftmost list's tasks land in the first remaining list", () => {
    const board: Board = {
      lists: [list({ $id: 'l0', order: 0 }), list({ $id: 'l1', order: 1 }), list({ $id: 'l2', order: 2 })],
      tasks: [task({ $id: 't1', listId: 'l0', order: 0 })],
    }
    const result = deleteList(board, 'l0')
    const moved = result.tasks.find((t) => t.$id === 't1')
    expect(moved).toEqual(expect.objectContaining({ listId: 'l1', order: 0 }))
    expect(result.lists.map((l) => l.$id)).toEqual(['l1', 'l2'])
  })

  it('unknown id -> unchanged', () => {
    const board: Board = { lists: [list({ $id: 'l0' }), list({ $id: 'l1' })], tasks: [task({ $id: 't1' })] }
    expect(deleteList(board, 'unknown')).toEqual(board)
  })

  it('single-list board -> unchanged (no orphaned tasks)', () => {
    const board: Board = { lists: [list({ $id: 'l0' })], tasks: [task({ $id: 't1', listId: 'l0' })] }
    expect(deleteList(board, 'l0')).toEqual(board)
  })
})

describe('renameList', () => {
  it('renames', () => {
    const board: Board = { lists: [list({ $id: 'l0', name: 'To do' })], tasks: [] }
    const result = renameList(board, 'l0', 'Doing')
    expect(result.lists[0].name).toBe('Doing')
  })

  it("keeps the list's tasks attached", () => {
    const board: Board = {
      lists: [list({ $id: 'l0', name: 'To do' })],
      tasks: [task({ $id: 't1', listId: 'l0' })],
    }
    const result = renameList(board, 'l0', 'Doing')
    expect(result.tasks).toEqual(board.tasks)
  })

  it('unknown id -> unchanged', () => {
    const board: Board = { lists: [list({ $id: 'l0', name: 'To do' })], tasks: [] }
    expect(renameList(board, 'unknown', 'Doing')).toEqual(board)
  })

  it('leaves every other list untouched', () => {
    const board: Board = {
      lists: [list({ $id: 'l0', name: 'To do' }), list({ $id: 'l1', name: 'Done' })],
      tasks: [],
    }
    const result = renameList(board, 'l0', 'Doing')
    expect(result.lists.find((l) => l.$id === 'l1')).toEqual(board.lists[1])
  })
})

describe('addList', () => {
  it('appends with order = max+1', () => {
    const lists = [list({ $id: 'l0', order: 0 }), list({ $id: 'l1', order: 3 })]
    const result = addList(lists, 'Blocked')
    expect(result).toEqual({
      lists: [...lists, { $id: '', name: 'Blocked', order: 4, updatedAt: '' }],
    })
  })

  it('order 0 on an empty list', () => {
    const result = addList([], 'To do')
    expect(result).toEqual({ lists: [{ $id: '', name: 'To do', order: 0, updatedAt: '' }] })
  })

  it('empty name -> the exact error string', () => {
    expect(addList([], '')).toEqual({ error: 'Name a list before adding it.' })
  })

  it('whitespace-only name -> the exact error string', () => {
    expect(addList([], '   ')).toEqual({ error: 'Name a list before adding it.' })
  })

  it('exact duplicate -> the exact error string', () => {
    const lists = [list({ $id: 'l0', name: 'To do' })]
    expect(addList(lists, 'To do')).toEqual({ error: 'That list already exists.' })
  })

  it('case-differing duplicate ("to do" vs "To do") -> the exact error string', () => {
    const lists = [list({ $id: 'l0', name: 'To do' })]
    expect(addList(lists, 'to do')).toEqual({ error: 'That list already exists.' })
  })

  it('duplicate differing only by surrounding whitespace -> the exact error string', () => {
    const lists = [list({ $id: 'l0', name: 'To do' })]
    expect(addList(lists, '  To do  ')).toEqual({ error: 'That list already exists.' })
  })

  it('trims the stored name', () => {
    const result = addList([], '  Blocked  ')
    expect(result).toEqual({ lists: [{ $id: '', name: 'Blocked', order: 0, updatedAt: '' }] })
  })
})

describe('datedTasksToEvents', () => {
  it('maps a dated board task', () => {
    const tasks = [task({ $id: 't1', personId: 'p1', title: 'Buy gift', date: '2026-08-01', looseEnd: false })]
    expect(datedTasksToEvents(tasks)).toEqual([
      { $id: 't1', personId: 'p1', title: 'Buy gift', date: '2026-08-01' },
    ])
  })

  it('excludes a dateless task', () => {
    const tasks = [task({ $id: 't1', date: '', looseEnd: false })]
    expect(datedTasksToEvents(tasks)).toEqual([])
  })

  it('excludes a dated thread', () => {
    const tasks = [task({ $id: 't1', date: '2026-08-01', looseEnd: true })]
    expect(datedTasksToEvents(tasks)).toEqual([])
  })

  it('empty input -> []', () => {
    expect(datedTasksToEvents([])).toEqual([])
  })

  it('shape matches CalTask exactly', () => {
    const tasks = [task({
      $id: 't1', personId: 'p1', title: 'Buy gift', date: '2026-08-01', looseEnd: false,
      listId: 'l0', desc: 'extra', done: false, order: 2, updatedAt: '2026-01-01',
    })]
    expect(datedTasksToEvents(tasks)).toEqual([{ $id: 't1', personId: 'p1', title: 'Buy gift', date: '2026-08-01' }])
  })
})

describe('openThreads', () => {
  it("returns that person's threads only", () => {
    const tasks = [task({ $id: 't1', personId: 'lena', looseEnd: true })]
    expect(openThreads(tasks, 'lena').map((t) => t.$id)).toEqual(['t1'])
  })

  it('never another person\'s', () => {
    const tasks = [
      task({ $id: 't1', personId: 'lena', looseEnd: true }),
      task({ $id: 't2', personId: 'sam', looseEnd: true }),
    ]
    expect(openThreads(tasks, 'lena').map((t) => t.$id)).toEqual(['t1'])
  })

  it('excludes non-thread tasks', () => {
    const tasks = [
      task({ $id: 't1', personId: 'lena', looseEnd: true }),
      task({ $id: 't2', personId: 'lena', looseEnd: false }),
    ]
    expect(openThreads(tasks, 'lena').map((t) => t.$id)).toEqual(['t1'])
  })

  it('includes threads already done (they stay listed, struck through)', () => {
    const tasks = [task({ $id: 't1', personId: 'lena', looseEnd: true, done: true })]
    expect(openThreads(tasks, 'lena').map((t) => t.$id)).toEqual(['t1'])
  })

  it('empty for a person with none', () => {
    expect(openThreads([], 'lena')).toEqual([])
  })
})
