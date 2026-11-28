import importlib.util
import unittest
import tempfile
from pathlib import Path
from PIL import Image, ImageDraw

spec=importlib.util.spec_from_file_location("normalize",Path(__file__).with_name("normalize-club-crests.py"))
module=importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class NormalizationTests(unittest.TestCase):
    def test_padded_circle_preserves_exact_art(self):
        image=Image.new("RGBA",(945,944))
        ImageDraw.Draw(image).ellipse((146,141,791,786),fill=(20,145,65,255))
        result,status=module.normalize(image)
        self.assertEqual(status,"normalized")
        self.assertGreater(module.metrics(result)["extent"],.96)
        self.assertLessEqual(module.metrics(result)["extent"],.98)
        self.assertEqual(image.crop(image.getchannel("A").getbbox()).tobytes(),result.crop(result.getchannel("A").getbbox()).tobytes())
        self.assertLess(module.metrics(result)["centerOffset"],.002)

    def test_tall_and_wide_marks_not_stretched(self):
        for size in [(40,100),(100,40)]:
            im=Image.new("RGBA",(200,200))
            art=Image.new("RGBA",size,(50,30,90,255))
            im.paste(art,(20,20))
            result,status=module.normalize(im)
            self.assertEqual(status,"normalized")
            self.assertEqual(result.crop(result.getchannel("A").getbbox()).size,size)

    def test_opaque_and_already_full_circle_preserved(self):
        im=Image.new("RGBA",(100,100),(255,255,255,255))
        self.assertEqual(module.normalize(im)[1],"opaque-background-review")
        im=Image.new("RGBA",(100,100))
        ImageDraw.Draw(im).ellipse((0,0,99,99),fill=(10,20,30,255))
        self.assertEqual(module.normalize(im)[1],"within-tolerance")

    def test_exact_quoted_paths_only(self):
        text='logoSrc: "루베.webp", another: "./루베.webp", remote: "https://example.org/루베.webp", other: "test루베.webp"'
        result=module.replace_refs(text,{"루베.webp":"utd-crest-abc.webp"})
        self.assertEqual(result,'logoSrc: "utd-crest-abc.webp", another: "./utd-crest-abc.webp", remote: "https://example.org/루베.webp", other: "test루베.webp"')

    def test_full_pipeline_keeps_sources_and_reference(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            im=Image.new("RGBA",(100,100))
            ImageDraw.Draw(im).ellipse((30,30,70,70),fill=(20,30,50,255))
            name="test.webp";im.save(root/name,lossless=True)
            original=(root/name).read_bytes()
            (root/"data.js").write_text('logoSrc: "test.webp", other:"dd.svg"',encoding="utf8")
            (root/"push-client.js").write_text('"test.webp"',encoding="utf8")
            old=module.CLUBS
            try:
                module.CLUBS=[name]
                report=module.generate(root)
                target=report["mapping"][name]
                self.assertTrue((root/target).is_file())
                self.assertEqual(original,(root/name).read_bytes())
                self.assertIn(target,(root/"data.js").read_text())
                self.assertIn("dd.svg",(root/"data.js").read_text())
                self.assertEqual('"test.webp"',(root/"push-client.js").read_text())
            finally:
                module.CLUBS=old

if __name__=="__main__":
    unittest.main()
