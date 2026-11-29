
// export type TileType = typeof tileType[keyof typeof tileType]

import { Xorshift } from "./xorshift"

export class Point {
    x: number
    y: number

    constructor(x: number = -1, y: number = -1) {
        this.x = x
        this.y = y
    }

    equal(p: Point): boolean {
        if (p.x != this.x || p.y != this.y) {
            return false
        }

        return true
    }
}

export enum direction {
    north
    , east
    , south
    , west
}

export enum TileType {
    Board
    , Column
    , Wall
}

export const TileChar = [
    '_'  // TileType.Board: ''
    , 'C' // TileType.Column: ''
    , 'W' // TileType.Wall: ''
]

// 柱を1本倒した記録
export type Topple = {
    column: Point   // 倒した柱
    wall: Point     // 倒してできた壁
    rolls: number[] // 振ったサイコロの目（振り直しを含む。最後の目で倒す向きが決まる）
}

export class Maze {
    width: number   // 迷路の幅のマス
    height: number  // 迷路の奥行きのマス
    floor: number[][]   // 二次元迷路の全体

    constructor(width: number, height: number) {
        this.width = width
        this.height = height
        // this.floor = []
        this.init()
    }

    // 迷路全体の配列を構築する
    init(carpet = TileType.Board) {
        this.floor = []
        for (let j: number = 0; j < this.height; j++) {
            const row: number[] = []
            for (let i: number = 0; i < this.width; i++) {
                row.push(carpet)
            }
            this.floor.push(row)
            // console.log(`${this.floor[j]}`)
        }
        console.log('initialized.')
    }

    point(point: Point): number {
        if (point.y < 0 || point.y >= this.height) {
            return -1
        }

        if (point.x < 0 || point.x >= this.width) {
            return -1
        }

        // console.log(`${point.x}, ${point.y}`)
        return this.floor[point.y][point.x]
    }
}

export class MazeBuilder {
    maze: Maze      // 迷路情報
    xorshift: Xorshift
    topples: Topple[]   // 柱を倒した記録（倒した順）

    constructor(width: number, height: number) {
        // シードが0だと乱数が0のままになるので1以上にする
        this.xorshift = new Xorshift(Math.floor(Math.random() * 1000) + 1)

        this.maze = new Maze(width, height)
        this.maze.init()
        this.topples = []
    }

    get_maze(): Maze {
        return this.maze
    }


    // ひとマスおきに柱(1)を立てる
    pile_driving() {
        for (let j: number = 1; j < this.maze.height; j += 2) {
            for (let i: number = 1; i < this.maze.width; i += 2) {
                this.maze.floor[j][i] = TileType.Column
            }
        }
        console.log('piles drivered.')
    }

    // 柱を倒す順番（一番下の段から上へ、同じ段は左から右へ）
    column_order(): Point[] {
        const columns: Point[] = []
        for (let y: number = this.maze.height - 2; y >= 1; y -= 2) {
            for (let x: number = 1; x <= this.maze.width - 1; x += 2) {
                columns.push(new Point(x, y))
            }
        }
        return columns
    }

    // すべての柱を一番下の段から順に倒して迷路を作る（まだ倒していない柱だけ）
    make_maze() {
        for (const column of this.column_order().slice(this.topples.length)) {
            this.make_wall(column.x, column.y)
        }
        console.log('made maze.')
    }

    // サイコロを振って1から6の目を返す
    roll_dice(): number {
        // next() は1を返すことがあるので、6を超えないようにする
        return Math.min(Math.floor(this.xorshift.next() * 6), 5) + 1
    }

    // 指定した柱をサイコロで決めた向きに倒して壁(2)を作る。倒した先がすでに壁のときは振り直す
    // 一番下の段: 1:左 2:上 3:右 4:下 5,6:振り直し
    // 二段目以降: 1,4:左 2,5:上 3,6:右（下には倒せない）
    make_wall(x: number, y: number) {
        if (this.maze.floor[y][x] != TileType.Column) {
            throw new Error(`${x}:${y}には柱がありません。(${this.maze.floor[y][x]})`)
        }

        const column = new Point(x, y)
        const rolls: number[] = []
        let wall: Point | undefined = undefined

        while (wall == undefined) {
            const dice = this.roll_dice()
            rolls.push(dice)
            wall = this.topple_target(column, dice)  // undefinedのときは振り直し
        }

        this.topple(column, wall, rolls)
    }

    // サイコロの目が指す向きの先（5,6などで振り直しのときはundefined）
    dice_target(column: Point, dice: number): Point | undefined {
        const is_bottom_row = column.y == this.maze.height - 2
        return is_bottom_row
            ? this.bottom_row_target(dice, column.x, column.y)
            : this.upper_row_target(dice, column.x, column.y)
    }

    // サイコロの目で柱を倒せる先。倒した先がすでに壁のときも振り直しなのでundefined
    topple_target(column: Point, dice: number): Point | undefined {
        const target = this.dice_target(column, dice)
        if (target == undefined || this.maze.point(target) != TileType.Board) {
            return undefined
        }
        return target
    }

    // 柱を倒して壁を作り、記録する
    topple(column: Point, wall: Point, rolls: number[]) {
        this.maze.floor[wall.y][wall.x] = TileType.Wall
        this.topples.push({ column, wall, rolls: [...rolls] })
    }

    // 最後に倒した柱を起こして元に戻す
    undo_topple(): Topple | undefined {
        const topple = this.topples.pop()
        if (topple) {
            this.maze.floor[topple.wall.y][topple.wall.x] = TileType.Board
        }
        return topple
    }

    // 一番下の段で、サイコロの目から倒す先を決める（undefinedは振り直し）
    bottom_row_target(dice: number, x: number, y: number): Point | undefined {
        switch (dice) {
            case 1: return new Point(x - 1, y)  // ひだり
            case 2: return new Point(x, y - 1)  // うえ
            case 3: return new Point(x + 1, y)  // みぎ
            case 4: return new Point(x, y + 1)  // した
            default: return undefined           // 5,6は振り直し
        }
    }

    // 二段目以降で、サイコロの目から倒す先を決める
    upper_row_target(dice: number, x: number, y: number): Point {
        switch (dice) {
            case 1:
            case 4:
                return new Point(x - 1, y)  // ひだり
            case 2:
            case 5:
                return new Point(x, y - 1)  // うえ
            default:
                return new Point(x + 1, y)  // みぎ（3,6）
        }
    }

    debug_print_maze() {
        this.maze.floor.forEach(row => {
            const line = row.map((f) => {
                // return `${String(f).padStart(3, '0')}`
                return TileChar[f]
            })
            console.log(line.join(''))

        });
    }
}

