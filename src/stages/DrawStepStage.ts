import p5 from "p5"
import { CONST } from "../constants"
import { Maze, Point, TileType, Topple } from "../maze_builder"
import { AbstractStage } from "./AbstractStage"

// 棒倒し法で柱を倒した順に、ひとつずつ壁を描画するステージ
export class DrawStepStage extends AbstractStage {
    topples: Topple[]       // 柱を倒した記録（倒した順）
    topple_pointer: number  // 次に倒す柱の番号
    roll_pointer: number    // 倒している柱で、次に見せるサイコロの目の番号
    show_dice: boolean      // trueのときはサイコロの目を1回ずつ描く
    roll_count: number      // これまでに振ったサイコロの回数
    border_outline: number
    color_dict: string[]

    constructor(p: p5, panel_size: number, topples: Topple[], show_dice: boolean, outline: number = 10) {
        super(p, panel_size, outline)
        this.topples = topples
        this.topple_pointer = 0
        this.roll_pointer = 0
        this.show_dice = show_dice
        this.roll_count = 0

        this.color_dict = []
        this.color_dict[TileType.Board] = CONST.COLOR_TILE_BOARD
        this.color_dict[TileType.Column] = CONST.COLOR_TILE_COLUMN
        this.color_dict[TileType.Wall] = CONST.COLOR_TILE_WALL
    }


    // Stage関数を返す
    get_stage() {
        return (m: Maze, p: p5) => {
            // 終了条件
            if (this.topple_pointer >= this.topples.length) {
                return true
            }

            const topple = this.topples[this.topple_pointer]

            if (this.show_dice) {
                // サイコロを1回振るごとに1ステップ
                const dice = topple.rolls[this.roll_pointer]
                this.roll_pointer++
                this.roll_count++

                if (this.roll_pointer < topple.rolls.length) {
                    // 振り直しになる目は柱の上に書く
                    this.mark(p, dice.toString(), topple.column, this.color_dict[TileType.Column])
                    return false
                }

                // 倒す向きが決まった目は壁の中に書き込み、柱の上の目は消す
                this.draw_rect(p, topple.column, this.color_dict[TileType.Column])
                this.draw_rect(p, topple.wall, this.color_dict[TileType.Wall])
                this.text(dice.toString(), topple.wall, CONST.COLOR_DICE_ON_WALL)
            }
            else {
                // 柱を1本倒して、壁を1つ塗る
                this.draw_rect(p, topple.wall, this.color_dict[TileType.Wall])
                this.roll_count += topple.rolls.length
            }

            this.topple_pointer++
            this.roll_pointer = 0

            return this.topple_pointer >= this.topples.length
        }
    }

    get finished(): boolean {
        return this.topple_pointer >= this.topples.length
    }

    // すべての柱を倒し終えた迷路を描き直す（途中だった柱も倒しきる）
    draw_complete(m: Maze, p: p5) {
        for (let i = this.topple_pointer; i < this.topples.length; i++) {
            this.roll_count += this.topples[i].rolls.length - (i == this.topple_pointer ? this.roll_pointer : 0)
        }
        this.topple_pointer = this.topples.length
        this.roll_pointer = 0

        this.draw_board(m, p)
        for (const topple of this.topples) {
            this.draw_rect(p, topple.wall, this.color_dict[TileType.Wall])
            if (this.show_dice) {
                this.text(topple.rolls[topple.rolls.length - 1].toString(), topple.wall, CONST.COLOR_DICE_ON_WALL)
            }
        }
    }

    // 柱を倒す前の盤面（床と柱）を描く。ステージ開始前に呼んでおく
    draw_board(m: Maze, p: p5) {
        const point = new Point()
        for (point.y = 0; point.y < m.height; point.y++) {
            for (point.x = 0; point.x < m.width; point.x++) {
                const f = m.floor[point.y][point.x]
                const tile = f == TileType.Wall ? TileType.Board : f
                this.draw_rect(p, point, this.color_dict[tile])
            }
        }
    }

}
