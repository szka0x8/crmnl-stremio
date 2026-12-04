# joins src/web/crmnl/*.js (sorted by name) into one script, all parts share one scope
# cmake -DDIR=<parts dir> -DOUT=<file> -P concat_js.cmake
file(GLOB parts "${DIR}/*.js")
list(SORT parts)
set(js "// crmnl shell glue for the official stremio web, built from src/web/crmnl/\n(function () {\n")
foreach(p IN LISTS parts)
    file(READ "${p}" c)
    string(APPEND js "${c}\n")
endforeach()
string(APPEND js "})();\n")
# only touch the file when something changed so the resource doesn't rebuild for nothing
if(EXISTS "${OUT}")
    file(READ "${OUT}" old)
    if(old STREQUAL js)
        return()
    endif()
endif()
file(WRITE "${OUT}" "${js}")
