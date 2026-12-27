package demo

import (
	"bytes"
	"image"
	"image/color"
	"image/draw"
	"image/png"
)

const (
	pictureWidth  = 960
	pictureHeight = 540
	rowHeight     = 52
	rowCount      = 7
	margin        = 32
)

func samplePicture(changed bool) ([]byte, error) {
	picture := image.NewRGBA(image.Rect(0, 0, pictureWidth, pictureHeight))
	fill := func(x, y, width, height int, shade color.Color) {
		draw.Draw(picture, image.Rect(x, y, x+width, y+height), image.NewUniform(shade), image.Point{}, draw.Src)
	}
	fill(0, 0, pictureWidth, pictureHeight, color.White)
	fill(0, 0, pictureWidth, 2*margin, color.RGBA{R: 24, G: 53, B: 79, A: 255})
	if changed {
		fill(pictureWidth-margin-240, 2*margin+10, 14, 14, color.RGBA{R: 24, G: 53, B: 79, A: 255})
		fill(pictureWidth-margin-216, 2*margin+12, 216, 10, color.Gray{Y: 120})
	}
	for row := range rowCount {
		top := 3*margin + row*rowHeight
		fill(margin, top+rowHeight-1, pictureWidth-2*margin, 1, color.Gray{Y: 220})
		fill(margin, top+rowHeight/3, 90, 14, color.Gray{Y: 150})
		fill(margin+160, top+rowHeight/3, 260+20*(row%3), 14, color.Gray{Y: 190})
		badge := color.RGBA{R: 74, G: 145, B: 106, A: 255}
		if !changed && row%3 == 1 {
			badge = color.RGBA{R: 190, G: 74, B: 60, A: 255}
		}
		fill(pictureWidth-margin-120, top+rowHeight/3, 120, 14, badge)
	}
	var encoded bytes.Buffer
	err := png.Encode(&encoded, picture)
	return encoded.Bytes(), err
}
