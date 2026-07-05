from flask import Flask, render_template, request
import cv2
import numpy as np
import base64
import os

app = Flask(__name__)

# مسار ملف الذكاء الاصطناعي
MODEL_PATH = "EDSR_x4.pb"

@app.route("/", methods=["GET", "POST"])
def index():
    encoded_image = None
    error_msg = None
    
    if request.method == "POST":
        # التأكد من وجود ملف النموذج قبل المعالجة
        if not os.path.exists(MODEL_PATH):
            error_msg = "خطأ: ملف EDSR_x4.pb غير موجود في المجلد الرئيسي للبرنامج!"
            return render_template("index.html", encoded_image=None, error_msg=error_msg)
            
        file = request.files.get('image')
        if file and file.filename != '':
            try:
                # 1. تحويل الصورة المرفوعة إلى مصفوفة لـ OpenCV
                file_bytes = np.frombuffer(file.read(), np.uint8)
                img = cv2.imdecode(file_bytes, cv2.IMREAD_COLOR)
                
                # 2. تهيئة الذكاء الاصطناعي وتشغيله
                sr = cv2.dnn_superres.DnnSuperResImpl_create()
                sr.readModel(MODEL_PATH)
                sr.setModel("edsr", 4)
                
                print("⏳ جاري تحسين الجودة محلياً...")
                high_res_img = sr.upsample(img)
                
                # 3. تحويل النتيجة إلى صيغة لعرضها في الـ HTML
                _, buffer = cv2.imencode('.jpg', high_res_img)
                encoded_image = base64.b64encode(buffer).decode('utf-8')
                print("✅ تم التحسين بنجاح!")
                
            except Exception as e:
                error_msg = f"حدث خطأ أثناء المعالجة: {str(e)}"

    return render_template("index.html", encoded_image=encoded_image, error_msg=error_msg)

if __name__ == "__main__":
    # تشغيل السيرفر المحلي على بورت 5000 الخاص ببايثون
    app.run(host="127.0.0.1", port=5000, debug=True, use_reloader=False)